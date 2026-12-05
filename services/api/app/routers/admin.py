"""Admin endpoints for helper onboarding/suspension, partner vouch tokens, and infiltrator revocation."""

from __future__ import annotations

import secrets
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import require_roles
from app.core.security import decrypt_token, hash_identity, hash_secret
from app.db.models import (
    AuditLog,
    Member,
    PartnerOrganization,
    Post,
    VerificationRecord,
    VouchToken,
)
from app.db.session import get_db
from app.schemas.ops import HelperOnboardRequest, VouchTokenCreateRequest

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/helpers")
def list_helpers(
    _admin: Member = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> list[dict]:
    """List verified helpers and partner affiliations without exposing secrets."""
    rows = db.scalars(select(Member).where(Member.role == "helper").order_by(Member.created_at.desc())).all()
    org_names = {org.id: org.name for org in db.scalars(select(PartnerOrganization)).all()}
    return [
        {
            "id": h.id,
            "handle": h.handle,
            "helper_role": h.helper_role,
            "organization": org_names.get(h.helper_org_id or "", "Unassigned"),
            "is_suspended": h.is_suspended,
            "is_active": h.is_active,
            "created_at": h.created_at.isoformat(),
        }
        for h in rows
    ]


@router.get("/vouch-tokens")
def list_vouch_tokens(
    _admin: Member = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> list[dict]:
    """List vouch token issuance and redemption status without exposing token hashes."""
    rows = db.scalars(select(VouchToken).order_by(VouchToken.created_at.desc()).limit(50)).all()
    org_names = {org.id: org.name for org in db.scalars(select(PartnerOrganization)).all()}
    return [
        {
            "id": vt.id,
            "organization": org_names.get(vt.partner_org_id, "Partner Organization"),
            "is_redeemed": vt.is_redeemed,
            "created_at": vt.created_at.isoformat(),
        }
        for vt in rows
    ]


@router.post("/helpers", status_code=status.HTTP_201_CREATED)
def onboard_helper(
    payload: HelperOnboardRequest,
    admin: Member = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict:
    """FR-11.1: Onboard and verify a helper under a recorded organization and role."""
    if db.scalar(select(Member).where(Member.handle == payload.handle)):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Handle already exists.")

    org = db.scalar(select(PartnerOrganization).where(PartnerOrganization.name == payload.organization_name))
    if not org:
        org = PartnerOrganization(name=payload.organization_name, org_type="ngo", is_vetted=True)
        db.add(org)
        db.flush()

    helper = Member(
        handle=payload.handle,
        role="helper",
        helper_org_id=org.id,
        helper_role=payload.helper_role,
        secret_hash=hash_secret(payload.secret),
    )
    db.add(helper)
    db.flush()
    db.add(
        AuditLog(
            actor_id=admin.id,
            actor_role=admin.role,
            action="admin_onboard_helper",
            target_type="member",
            target_id=helper.id,
            notes=f"org={org.name}; helper_role={payload.helper_role}",
        )
    )
    db.commit()
    return {"id": helper.id, "handle": helper.handle, "organization": org.name, "helper_role": helper.helper_role}


@router.post("/helpers/{helper_id}/suspend", status_code=status.HTTP_200_OK)
def suspend_helper(
    helper_id: str,
    admin: Member = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict:
    """FR-11.10: Immediately suspend a helper and log the action."""
    helper = db.get(Member, helper_id)
    if not helper or helper.role != "helper":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Helper not found.")
    helper.is_suspended = True
    db.add(
        AuditLog(
            actor_id=admin.id,
            actor_role=admin.role,
            action="admin_suspend_helper",
            target_type="member",
            target_id=helper.id,
        )
    )
    db.commit()
    return {"suspended": True, "helper_id": helper.id}


@router.post("/vouch-tokens", status_code=status.HTTP_201_CREATED)
def issue_vouch_token(
    payload: VouchTokenCreateRequest,
    admin: Member = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict:
    """FR-1.8 / FR-11.9: Issue a single-use partner vouch code for members without Fayda ID."""
    org = db.scalar(select(PartnerOrganization).where(PartnerOrganization.name == payload.organization_name))
    if not org:
        org = PartnerOrganization(name=payload.organization_name, org_type="ngo", is_vetted=True)
        db.add(org)
        db.flush()

    raw_code = payload.code or f"EHIT-{secrets.token_hex(4).upper()}"
    token_hash = hash_identity(raw_code)
    if db.scalar(select(VouchToken).where(VouchToken.token_hash == token_hash)):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Vouch code already exists.")

    vt = VouchToken(
        token_hash=token_hash,
        partner_org_id=org.id,
        issued_by_member_id=admin.id,
    )
    db.add(vt)
    db.flush()
    db.add(
        AuditLog(
            actor_id=admin.id,
            actor_role=admin.role,
            action="admin_issue_vouch_token",
            target_type="vouch_token",
            target_id=vt.id,
            notes=f"org={org.name}",
        )
    )
    db.commit()
    return {"vouch_id": vt.id, "code": raw_code, "organization": org.name}


@router.post("/accounts/revoke-by-post/{post_id}", status_code=status.HTTP_200_OK)
def revoke_infiltrator_by_post(
    post_id: str,
    admin: Member = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict:
    """FR-1.9 & FR-1.6: Revoke infiltrator account and block id_hash without exposing identity."""
    post = db.get(Post, post_id)
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found.")
    member = db.get(Member, post.author_id)
    if not member:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    member.is_suspended = True
    post.status = "removed"

    blocked_hash = False
    if member.revocation_token_enc:
        id_hash = decrypt_token(member.revocation_token_enc)
        rec = db.scalar(select(VerificationRecord).where(VerificationRecord.id_hash == id_hash))
        if rec:
            rec.is_revoked = True
            blocked_hash = True

    db.add(
        AuditLog(
            actor_id=admin.id,
            actor_role=admin.role,
            action="admin_revoke_infiltrator",
            target_type="post",
            target_id=post.id,
            notes=f"hash_blocked={blocked_hash}",
        )
    )
    db.commit()
    return {"revoked": True, "hash_blocked": blocked_hash}

