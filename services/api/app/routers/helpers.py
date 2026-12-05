"""Structured helper consultations and role-restricted helper console (FR-4.5, FR-4.6, FR-11.2–11.10, SD-6)."""

from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_member, require_roles
from app.db.models import AuditLog, HelperConsultation, Member
from app.db.session import get_db
from app.schemas.ops import ConsultationCreateRequest, ConsultationOut, ConsultationRespondRequest
from app.services.pii import scan_and_scrub_pii

router = APIRouter(tags=["helpers"])


def _to_consultation_out(c: HelperConsultation) -> ConsultationOut:
    return ConsultationOut(
        id=c.id,
        member_handle=c.member_handle,
        category=c.category,
        preferred_language=c.preferred_language,
        shared_note=c.shared_note,
        opt_in_confirmed=c.opt_in_confirmed,
        status=c.status,
        helper_response=c.helper_response,
        created_at=c.created_at.isoformat(),
    )


@router.post("/consultations", response_model=ConsultationOut, status_code=status.HTTP_201_CREATED)
def request_helper_consultation(
    payload: ConsultationCreateRequest,
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> ConsultationOut:
    """FR-4.6 / FR-11.3 / FR-11.4 / SD-6: Structured menu consultation request requiring explicit opt-in."""
    if member.role != "member":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Member access required.")
    if not payload.opt_in_confirmed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit opt-in confirmation is required before sharing a consultation request with a helper.",
        )

    item = HelperConsultation(
        member_id=member.id,
        member_handle=member.handle,
        category=payload.category,
        preferred_language=payload.preferred_language,
        shared_note=scan_and_scrub_pii(payload.shared_note).redacted_text if payload.shared_note else None,
        opt_in_confirmed=True,
        status="open",
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return _to_consultation_out(item)


@router.get("/consultations/mine", response_model=List[ConsultationOut])
def list_my_consultations(
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> List[ConsultationOut]:
    rows = db.scalars(
        select(HelperConsultation)
        .where(HelperConsultation.member_id == member.id)
        .order_by(HelperConsultation.created_at.desc())
    ).all()
    return [_to_consultation_out(r) for r in rows]


@router.get("/helpers/consultations", response_model=List[ConsultationOut])
def list_helper_queue(
    helper: Member = Depends(require_roles("helper", "admin")),
    db: Session = Depends(get_db),
) -> List[ConsultationOut]:
    """FR-11.3 / FR-11.10: Show only what members opted to share and log helper queue access."""
    db.add(
        AuditLog(
            actor_id=helper.id,
            actor_role=helper.role,
            action="helper_view_consultations",
            target_type="consultation_queue",
            target_id="all",
            notes=f"role={helper.helper_role or 'admin'}",
        )
    )
    rows = db.scalars(
        select(HelperConsultation)
        .where(or_(HelperConsultation.helper_id.is_(None), HelperConsultation.helper_id == helper.id))
        .order_by(HelperConsultation.created_at.desc())
    ).all()
    db.commit()
    return [_to_consultation_out(r) for r in rows]


@router.post("/helpers/consultations/{consultation_id}/respond", response_model=ConsultationOut)
def respond_to_consultation(
    consultation_id: str,
    payload: ConsultationRespondRequest,
    helper: Member = Depends(require_roles("helper")),
    db: Session = Depends(get_db),
) -> ConsultationOut:
    """FR-2.5 / FR-11.1 / FR-11.10: Verified helper responds within their role and access is audited."""
    item = db.get(HelperConsultation, consultation_id)
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Consultation request not found.")
    if item.helper_id and item.helper_id != helper.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This consultation is assigned to another helper.")
    item.helper_id = helper.id
    item.helper_response = f"[{helper.helper_role or 'helper'}] {payload.response_text}"
    item.status = payload.status
    db.add(
        AuditLog(
            actor_id=helper.id,
            actor_role=helper.role,
            action="helper_respond_consultation",
            target_type="consultation",
            target_id=item.id,
            notes=f"helper_role={helper.helper_role}",
        )
    )
    db.commit()
    db.refresh(item)
    return _to_consultation_out(item)

