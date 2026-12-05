"""Stateless grounded AI Companion endpoint (FR-5.1–5.4, SD-9)."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.deps import get_current_member
from app.db.models import Member
from app.db.session import get_db
from app.schemas.ops import CompanionChatRequest, CompanionChatResponse
from app.services.companion import generate_companion_reply

router = APIRouter(prefix="/companion", tags=["companion"])


@router.post("/chat", response_model=CompanionChatResponse)
def companion_chat(
    payload: CompanionChatRequest,
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> CompanionChatResponse:
    result = generate_companion_reply(
        db,
        message=payload.message,
        language=payload.language or member.preferred_language,
        history=[{"role": h.role, "text": h.text} for h in payload.history],
    )
    return CompanionChatResponse(
        reply=result.reply,
        safe_steps=result.safe_steps,
        cited_guidance=result.cited_guidance,
        referrals=result.referrals,
        limitations_notice=result.limitations_notice,
        model_used=result.model_used,
        language=result.language,
    )

