"""Partner analytics endpoint enforcing k-anonymity (FR-8.1–8.3, FR-11.8)."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.deps import require_roles
from app.db.models import Member
from app.db.session import get_db
from app.schemas.ops import AnalyticsTrendsResponse
from app.services.analytics import query_anonymized_trends

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/trends", response_model=AnalyticsTrendsResponse)
def get_partner_trends(
    analyst: Member = Depends(require_roles("partner_analyst", "admin")),
    db: Session = Depends(get_db),
) -> AnalyticsTrendsResponse:
    """FR-8.1–8.3 / FR-11.8: Return anonymized aggregates with minimum group size enforcement."""
    settings = get_settings()
    data = query_anonymized_trends(db, min_group_size=settings.k_anonymity_min_members)
    return AnalyticsTrendsResponse(**data)

