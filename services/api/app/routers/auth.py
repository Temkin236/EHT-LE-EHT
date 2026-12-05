"""Authentication, verification, export, and account deletion endpoints."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.deps import get_current_member
from app.core.rate_limit import registration_limiter
from app.core.security import (
    create_access_token,
    decrypt_token,
    generate_recovery_code,
    hash_refresh_token,
    hash_secret,
    issue_refresh_token,
    verify_secret,
)
from app.db.models import (
    CircleMembership,
    HelperConsultation,
    Member,
    Post,
    PostReaction,
    PostReport,
    VerificationRecord,
)
from app.db.session import get_db
from app.schemas.auth import (
    AuthSessionResponse,
    DisclosureResponse,
    FaydaSandboxLoginRequest,
    FaydaSandboxVerifyRequest,
    MemberExportResponse,
    MemberLoginRequest,
    MemberPublicProfile,
    PartnerVouchVerifyRequest,
    RecoveryCodeResponse,
    RefreshTokenRequest,
    StaffLoginRequest,
)
from app.services.verification import (
    find_member_by_fayda_login,
    redeem_partner_vouch,
    register_verified_member,
    verify_fayda_sandbox,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _to_public_profile(member: Member) -> MemberPublicProfile:
    return MemberPublicProfile(
        id=member.id,
        handle=member.handle,
        role=member.role,
        preferred_language=member.preferred_language,
        region_band=member.region_band,
        helper_role=member.helper_role,
    )


def _issue_session(
    db: Session,
    member: Member,
    *,
    recovery_code: str | None = None,
) -> AuthSessionResponse:
    """Issue a short-lived access JWT plus a rotating hashed refresh token persisted on Member."""
    access_token = create_access_token(member.id, member.role, member.handle)
    raw_refresh, refresh_hash, refresh_expires_at = issue_refresh_token()
    member.refresh_token_hash = refresh_hash
    member.refresh_expires_at = refresh_expires_at
    db.commit()
    db.refresh(member)
    return AuthSessionResponse(
        access_token=access_token,
        refresh_token=raw_refresh,
        recovery_code=recovery_code,
        member=_to_public_profile(member),
    )


@router.get("/disclosure", response_model=DisclosureResponse)
def get_pre_verification_disclosure() -> DisclosureResponse:
    """FR-1.7, SD-3, SD-4, and Section 3.11 disclosure shown before verification."""
    settings = get_settings()
    return DisclosureResponse(
        data_collected=[
            "One-way cryptographic hash of your verification credential (to prevent duplicates and block revoked infiltrators)",
            "Randomly generated anonymous handle and optional region band (never GPS)",
            "Circle posts and replies you choose to submit",
        ],
        discarded_immediately=[
            "National ID number, ID images, real name, date of birth, and verification selfie",
        ],
        encryption_scope=(
            "Circle posts are encrypted in transit and at rest and moderated on the server because circles are semi-public. "
            "AI Companion history stays on your device by default, and private helper consultation notes are shared only with your chosen opt-in."
        ),
        ai_prototype_notice=(
            "Automated safety moderation and AI Companion responses strip phone numbers, emails, handles, and URLs before processing. "
            "Member handles and verification records are never shared."
        ),
        authority_disclosure_policy=(
            "ምርኩዝ is not a police reporting channel and does not automatically forward member information to authorities. "
            "You remain in full control of external referrals and reporting."
        ),
        sandbox_mode=settings.verification_mode == "sandbox",
    )


@router.post("/verify/fayda-sandbox", response_model=AuthSessionResponse)
def register_with_fayda_sandbox(
    payload: FaydaSandboxVerifyRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> AuthSessionResponse:
    client_host = request.client.host if request.client else "unknown"
    registration_limiter.check(f"reg:{client_host}")

    if not payload.consent_accepted:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You must acknowledge the privacy and verification disclosure before continuing.",
        )

    outcome = verify_fayda_sandbox(
        fayda_id=payload.fayda_id,
        selfie_confirmed=payload.selfie_confirmed,
        selfie_liveness_score=payload.selfie_liveness_score,
        eligible_woman_or_girl=payload.eligible_woman_or_girl,
    )
    member, recovery_code = register_verified_member(
        db,
        outcome=outcome,
        preferred_language=payload.preferred_language,
        region_band=payload.region_band,
    )
    return _issue_session(db, member, recovery_code=recovery_code)


@router.post("/verify/vouch", response_model=AuthSessionResponse)
def register_with_partner_vouch(
    payload: PartnerVouchVerifyRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> AuthSessionResponse:
    client_host = request.client.host if request.client else "unknown"
    registration_limiter.check(f"reg:{client_host}")

    if not payload.consent_accepted:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You must acknowledge the privacy and verification disclosure before continuing.",
        )

    outcome = redeem_partner_vouch(db, vouch_code=payload.vouch_code)
    member, recovery_code = register_verified_member(
        db,
        outcome=outcome,
        preferred_language=payload.preferred_language,
        region_band=payload.region_band,
    )
    return _issue_session(db, member, recovery_code=recovery_code)


@router.post("/login/fayda-sandbox", response_model=AuthSessionResponse)
def login_with_fayda_sandbox(
    payload: FaydaSandboxLoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> AuthSessionResponse:
    """Allow an already-verified member to re-authenticate with Fayda + live selfie."""
    client_host = request.client.host if request.client else "unknown"
    registration_limiter.check(f"fayda-login:{client_host}")

    outcome = verify_fayda_sandbox(
        fayda_id=payload.fayda_id,
        selfie_confirmed=payload.selfie_confirmed,
        selfie_liveness_score=payload.selfie_liveness_score,
        eligible_woman_or_girl=payload.eligible_woman_or_girl,
    )
    member = find_member_by_fayda_login(db, outcome=outcome)
    return _issue_session(db, member)


@router.post("/member/login", response_model=AuthSessionResponse)
def member_login(
    payload: MemberLoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> AuthSessionResponse:
    """Sign back into an existing anonymous member account using Handle + Recovery Code."""
    client_host = request.client.host if request.client else "unknown"
    registration_limiter.check(f"member-login:{client_host}")

    member = db.scalar(select(Member).where(Member.handle == payload.handle.strip()))
    normalized_code = payload.recovery_code.strip().upper()
    if (
        not member
        or member.role != "member"
        or not member.secret_hash
        or not verify_secret(normalized_code, member.secret_hash)
    ):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid handle or recovery code.")
    if not member.is_active or member.is_suspended:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Member account is inactive or suspended.")

    return _issue_session(db, member)


@router.post("/refresh", response_model=AuthSessionResponse)
def refresh_session(
    payload: RefreshTokenRequest,
    db: Session = Depends(get_db),
) -> AuthSessionResponse:
    """Exchange a valid refresh token for a fresh access JWT and rotated refresh token."""
    token_hash = hash_refresh_token(payload.refresh_token.strip())
    member = db.scalar(select(Member).where(Member.refresh_token_hash == token_hash))
    if not member or not member.refresh_expires_at:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired refresh token.")

    expires_at = (
        member.refresh_expires_at
        if member.refresh_expires_at.tzinfo is not None
        else member.refresh_expires_at.replace(tzinfo=timezone.utc)
    )
    if expires_at <= datetime.now(timezone.utc):
        member.refresh_token_hash = None
        member.refresh_expires_at = None
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired. Please sign in again.")

    if not member.is_active or member.is_suspended:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is inactive or suspended.")

    return _issue_session(db, member)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout_session(
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> None:
    """Revoke the active refresh token on explicit exit/logout."""
    member.refresh_token_hash = None
    member.refresh_expires_at = None
    db.commit()


@router.post("/staff/login", response_model=AuthSessionResponse)
def staff_login(
    payload: StaffLoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> AuthSessionResponse:
    client_host = request.client.host if request.client else "unknown"
    registration_limiter.check(f"staff:{client_host}")

    handle = payload.handle.strip()
    secret = payload.secret
    member = db.scalar(select(Member).where(func.lower(Member.handle) == handle.lower()))
    secret_ok = bool(
        member
        and member.secret_hash
        and (
            verify_secret(secret, member.secret_hash)
            or (secret.strip() != secret and verify_secret(secret.strip(), member.secret_hash))
        )
    )
    if not member or not secret_ok:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials.")
    if not member.is_active or member.is_suspended:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Staff account is inactive or suspended.")

    return _issue_session(db, member)


@router.get("/me", response_model=MemberPublicProfile)
def read_me(member: Member = Depends(get_current_member)) -> MemberPublicProfile:
    return _to_public_profile(member)


@router.post("/me/recovery-code", response_model=RecoveryCodeResponse)
def rotate_my_recovery_code(
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> RecoveryCodeResponse:
    """Issue a new one-time recovery code for an already signed-in anonymous member."""
    if member.role != "member":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Recovery codes are only available for community member accounts.",
        )
    recovery_code = generate_recovery_code()
    member.secret_hash = hash_secret(recovery_code)
    db.commit()
    return RecoveryCodeResponse(handle=member.handle, recovery_code=recovery_code)


@router.get("/me/export", response_model=MemberExportResponse)
def export_my_data(
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> MemberExportResponse:
    """PR-3: Allow members to export their own handle, posts, and consultations."""
    posts = db.scalars(select(Post).where(Post.author_id == member.id)).all()
    consultations = db.scalars(
        select(HelperConsultation).where(HelperConsultation.member_id == member.id)
    ).all()
    return MemberExportResponse(
        member=_to_public_profile(member),
        posts=[
            {
                "id": p.id,
                "circle_id": p.circle_id,
                "body": p.body,
                "status": p.status,
                "created_at": p.created_at.isoformat(),
            }
            for p in posts
        ],
        consultations=[
            {
                "id": c.id,
                "category": c.category,
                "status": c.status,
                "shared_note": c.shared_note,
                "created_at": c.created_at.isoformat(),
            }
            for c in consultations
        ],
        note="Verification hashes are one-way and excluded. AI Companion history is stored only on your device.",
    )


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_account(
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> None:
    """FR-1.5 / PR-3 / AC-5: Permanently delete account and all associated content."""
    if member.revocation_token_enc:
        try:
            id_hash = decrypt_token(member.revocation_token_enc)
            record = db.scalar(select(VerificationRecord).where(VerificationRecord.id_hash == id_hash))
            # Delete verification record unless revoked (infiltrator blocklist preserved anonymously).
            if record and not record.is_revoked:
                db.delete(record)
        except Exception:
            pass

    db.query(PostReaction).filter(PostReaction.member_id == member.id).delete()
    db.query(PostReport).filter(PostReport.reporter_id == member.id).delete()
    db.query(HelperConsultation).filter(HelperConsultation.member_id == member.id).delete()
    db.query(CircleMembership).filter(CircleMembership.member_id == member.id).delete()

    member_posts = db.scalars(select(Post).where(Post.author_id == member.id)).all()
    for p in member_posts:
        db.delete(p)

    db.delete(member)
    db.commit()

