"""Moderator review queue and audit logging endpoints (FR-9.1–9.3, FR-11.7, AC-4)."""

from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import require_roles
from app.db.models import AuditLog, Member, ModerationRecord, Post, PostReport
from app.db.session import get_db
from app.schemas.ops import AuditLogOut, ModerationActionRequest, ModerationQueueItem

router = APIRouter(prefix="/moderation", tags=["moderation"])


@router.get("/queue", response_model=List[ModerationQueueItem])
def get_review_queue(
    reviewer: Member = Depends(require_roles("moderator", "admin", "partner_analyst")),
    db: Session = Depends(get_db),
) -> List[ModerationQueueItem]:
    """FR-9.1 / FR-11.7: Show flagged content, AI reason, severity, and reported context ONLY (no identity)."""
    allowed_statuses = ["escalated"] if reviewer.role == "partner_analyst" else ["pending", "escalated"]
    records = db.scalars(
        select(ModerationRecord)
        .where(ModerationRecord.queue_status.in_(allowed_statuses))
        .order_by(ModerationRecord.created_at.desc())
    ).all()

    items: List[ModerationQueueItem] = []
    for rec in records:
        post = db.get(Post, rec.post_id)
        if not post:
            continue
        reports = db.scalars(select(PostReport).where(PostReport.post_id == post.id)).all()
        items.append(
            ModerationQueueItem(
                record_id=rec.id,
                post_id=post.id,
                content=post.body + ("\nPoll choices: " + " | ".join(post.poll_options) if post.poll_options else ""),
                language=rec.language,
                severity=rec.severity,
                confidence=rec.confidence,
                categories=rec.categories or [],
                ai_reason=rec.ai_reason,
                queue_status=rec.queue_status,
                appeal_status=rec.appeal_status,
                appeal_note=rec.appeal_note,
                report_count=len(reports),
                report_reasons=[r.reason_code for r in reports],
                created_at=rec.created_at.isoformat(),
            )
        )
    return items


@router.post("/queue/{record_id}/action", status_code=status.HTTP_200_OK)
def act_on_queue_item(
    record_id: str,
    payload: ModerationActionRequest,
    reviewer: Member = Depends(require_roles("moderator", "admin", "partner_analyst")),
    db: Session = Depends(get_db),
) -> dict:
    """FR-9.2 / AC-4 / ETH-2: Perform moderator decision and write immutable audit log."""
    record = db.get(ModerationRecord, record_id)
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Moderation record not found.")
    if reviewer.role == "partner_analyst" and record.queue_status != "escalated":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Partner reviewers may act on escalated cases only.")

    post = db.get(Post, record.post_id)
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found.")

    if payload.action == "approve":
        post.status = "published"
        record.queue_status = "resolved"
        if record.appeal_status == "pending":
            record.appeal_status = "accepted"
    elif payload.action == "remove":
        post.status = "removed"
        record.queue_status = "resolved"
        if record.appeal_status == "pending":
            record.appeal_status = "rejected"
    elif payload.action == "warn":
        post.status = "removed"
        record.queue_status = "resolved"
    elif payload.action == "suspend":
        post.status = "removed"
        record.queue_status = "resolved"
        author = db.get(Member, post.author_id)
        if author:
            author.is_suspended = True
    elif payload.action == "escalate":
        record.queue_status = "escalated"

    db.add(
        AuditLog(
            actor_id=reviewer.id,
            actor_role=reviewer.role,
            action=f"moderation_{payload.action}",
            target_type="post",
            target_id=post.id,
            notes=payload.notes,
        )
    )
    db.commit()
    return {
        "record_id": record.id,
        "post_id": post.id,
        "post_status": post.status,
        "queue_status": record.queue_status,
        "action": payload.action,
    }


@router.get("/audit-logs", response_model=List[AuditLogOut])
def list_audit_logs(
    reviewer: Member = Depends(require_roles("moderator", "admin")),
    db: Session = Depends(get_db),
) -> List[AuditLogOut]:
    logs = db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(100)).all()
    return [
        AuditLogOut(
            id=log.id,
            actor_id=log.actor_id,
            actor_role=log.actor_role,
            action=log.action,
            target_type=log.target_type,
            target_id=log.target_id,
            notes=log.notes,
            created_at=log.created_at.isoformat(),
        )
        for log in logs
    ]

