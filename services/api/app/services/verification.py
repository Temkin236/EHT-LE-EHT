"""Identity verification provider abstraction (FR-1.1–FR-1.9, SD-5)."""

from __future__ import annotations

from dataclasses import dataclass
import re
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    encrypt_token,
    generate_random_handle,
    generate_recovery_code,
    hash_identity,
    hash_secret,
)
from app.db.models import Circle, CircleMembership, Member, VerificationRecord, VouchToken


@dataclass
class VerificationOutcome:
    id_hash: str
    method: str
    vouch_org_id: str | None = None


def verify_fayda_sandbox(
    *,
    fayda_id: str,
    selfie_confirmed: bool,
    selfie_liveness_score: float,
    eligible_woman_or_girl: bool,
) -> VerificationOutcome:
    """Validate sandbox Fayda check + live selfie + eligibility without retaining raw ID/selfie (FR-1.4)."""
    settings = get_settings()
    if settings.verification_mode != "sandbox" and settings.verification_provider == "stub":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Production Fayda verification provider is not configured.",
        )

    cleaned_id = re.sub(r"[\s-]+", "", fayda_id.strip())
    if not re.fullmatch(r"\d{16}", cleaned_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Fayda number must be exactly 16 digits.",
        )
    if not selfie_confirmed or selfie_liveness_score < 0.70:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Live selfie match is required alongside Fayda verification (FR-1.1).",
        )
    if not eligible_woman_or_girl:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Eligibility check failed: this community is restricted to women and girls (FR-1.2).",
        )

    id_hash = hash_identity(cleaned_id)
    return VerificationOutcome(id_hash=id_hash, method="fayda_sandbox")


def redeem_partner_vouch(db: Session, *, vouch_code: str) -> VerificationOutcome:
    """Verify via vetted partner organization vouch token for members without Fayda ID (FR-1.8, FR-11.9)."""
    token_hash = hash_identity(vouch_code)
    vouch = db.scalar(select(VouchToken).where(VouchToken.token_hash == token_hash))
    if not vouch or vouch.is_redeemed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or already-redeemed partner vouch code.",
        )
    vouch.is_redeemed = True
    return VerificationOutcome(
        id_hash=hash_identity(f"vouch:{vouch.id}"),
        method="partner_vouch",
        vouch_org_id=vouch.partner_org_id,
    )


def register_verified_member(
    db: Session,
    *,
    outcome: VerificationOutcome,
    preferred_language: str,
    region_band: str | None,
) -> tuple[Member, str]:
    """Enforce duplicate/revoked ID hash checks and issue a pseudonymous Member handle + recovery code (FR-1.3, FR-1.4, FR-1.9)."""
    existing = db.scalar(
        select(VerificationRecord).where(VerificationRecord.id_hash == outcome.id_hash)
    )
    if existing:
        if existing.is_revoked:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This verification credential has been revoked and cannot re-register.",
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account already exists for this verification record.",
        )

    record = VerificationRecord(
        id_hash=outcome.id_hash,
        method=outcome.method,
        eligibility_passed=True,
        is_revoked=False,
        vouch_org_id=outcome.vouch_org_id,
    )
    db.add(record)

    handle = generate_random_handle()
    while db.scalar(select(Member).where(Member.handle == handle)):
        handle = generate_random_handle()

    recovery_code = generate_recovery_code()
    member = Member(
        handle=handle,
        role="member",
        preferred_language=preferred_language,
        region_band=region_band or "unspecified",
        revocation_token_enc=encrypt_token(outcome.id_hash),
        login_lookup_hash=hash_identity(f"login:{outcome.id_hash}"),
        secret_hash=hash_secret(recovery_code),
    )
    db.add(member)
    db.flush()

    # Auto-join general-support circle so new members can participate within seconds (NFR-5)
    general_circle = db.scalar(select(Circle).where(Circle.slug == "general-support"))
    if general_circle:
        db.add(CircleMembership(circle_id=general_circle.id, member_id=member.id))

    db.commit()
    db.refresh(member)
    return member, recovery_code


def find_member_by_fayda_login(db: Session, *, outcome: VerificationOutcome) -> Member:
    """Look up an existing verified member for returning Fayda sign-in without breaking FR-1.4/FR-1.9."""
    record = db.scalar(select(VerificationRecord).where(VerificationRecord.id_hash == outcome.id_hash))
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No verified account was found for this Fayda ID. Verify as a new member first.",
        )
    if record.is_revoked:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This verification credential has been revoked and cannot sign in.",
        )

    lookup_hash = hash_identity(f"login:{outcome.id_hash}")
    member = db.scalar(select(Member).where(Member.login_lookup_hash == lookup_hash))
    if not member or not member.is_active or member.is_suspended:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This member account is inactive or suspended.",
        )
    return member

