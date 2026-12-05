"""Public GREEN referral directory (UX-1, FR-4.4, FR-11.5) and vetted guidance endpoints (FR-11.6)."""

from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import ReferralService, VettedGuidanceDoc
from app.db.session import get_db

router = APIRouter(tags=["referrals"])


@router.get("/referrals")
def list_referrals(
    lang: str = Query(default="am", pattern="^(am|om|ti|so|en)$"),
    db: Session = Depends(get_db),
) -> dict:
    """Unauthenticated GREEN endpoint powering 2-tap / <10s public crisis help (UX-1, UX-2)."""
    services = db.scalars(select(ReferralService)).all()
    guidance = db.scalars(select(VettedGuidanceDoc).where(VettedGuidanceDoc.topic == "blackmail")).first()
    safe_steps = (guidance.body.get(lang) or guidance.body.get("en", [])) if guidance else [
        "Do not pay blackmailers.",
        "Preserve screenshots and usernames.",
        "Secure your accounts with 2FA.",
    ]
    return {
        "classification": "GREEN",
        "language": lang,
        "safe_steps": safe_steps,
        "services": [
            {
                "id": s.id,
                "name": s.name,
                "category": s.category,
                "phone": s.phone,
                "languages": s.languages,
                "availability": s.availability,
                "last_verified_at": s.last_verified_at,
                "verification_note": s.verification_note,
                "description": s.descriptions.get(lang) or s.descriptions.get("en", ""),
            }
            for s in services
        ],
    }


@router.get("/guidance")
def list_vetted_guidance(
    lang: str = Query(default="am", pattern="^(am|om|ti|so|en)$"),
    db: Session = Depends(get_db),
) -> List[dict]:
    docs = db.scalars(select(VettedGuidanceDoc)).all()
    return [
        {
            "id": d.id,
            "slug": d.slug,
            "topic": d.topic,
            "version": d.version,
            "reviewed_by": d.reviewed_by,
            "last_verified_at": d.last_verified_at,
            "title": d.titles.get(lang) or d.titles.get("en", ""),
            "points": d.body.get(lang) or d.body.get("en", []),
        }
        for d in docs
    ]

