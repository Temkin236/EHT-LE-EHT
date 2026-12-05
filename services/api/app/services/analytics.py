"""Anonymized partner analytics with k-anonymity cell suppression (FR-8.1–8.3, FR-11.8, SD-1)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Dict, List

from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_daily_analytics_bucket
from app.db.models import AnalyticsEvent


def record_anonymized_event(
    db: Session,
    *,
    abuse_type: str,
    language: str,
    region_band: str | None,
    member_id: str,
) -> None:
    """Persist an anonymized trend event separated from member identity and content."""
    day_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    db.add(
        AnalyticsEvent(
            event_date=day_iso,
            abuse_type=abuse_type,
            language=language or "am",
            region_band=region_band or "unspecified",
            anon_member_bucket=hash_daily_analytics_bucket(member_id, day_iso),
        )
    )


def query_anonymized_trends(
    db: Session,
    *,
    min_group_size: int | None = None,
) -> Dict:
    """Aggregate trends and suppress any cell with fewer than k distinct members (FR-8.2)."""
    k_min = min_group_size if min_group_size is not None else get_settings().k_anonymity_min_members
    stmt = (
        select(
            AnalyticsEvent.event_date,
            AnalyticsEvent.abuse_type,
            AnalyticsEvent.language,
            AnalyticsEvent.region_band,
            func.count(AnalyticsEvent.id).label("event_count"),
            func.count(distinct(AnalyticsEvent.anon_member_bucket)).label("distinct_members"),
        )
        .group_by(
            AnalyticsEvent.event_date,
            AnalyticsEvent.abuse_type,
            AnalyticsEvent.language,
            AnalyticsEvent.region_band,
        )
        .order_by(AnalyticsEvent.event_date.desc())
    )

    rows = db.execute(stmt).all()
    cells: List[dict] = []
    suppressed = 0
    for row in rows:
        if row.distinct_members < k_min:
            suppressed += 1
            continue
        cells.append(
            {
                "event_date": row.event_date,
                "abuse_type": row.abuse_type,
                "language": row.language,
                "region_band": row.region_band,
                "event_count": int(row.event_count),
                "distinct_members": int(row.distinct_members),
            }
        )

    return {
        "min_group_size": k_min,
        "suppressed_cells": suppressed,
        "cells": cells,
    }

