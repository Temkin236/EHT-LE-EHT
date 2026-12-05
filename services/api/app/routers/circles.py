"""Circles, anonymous posting, disappearing messages, crisis prompt, reactions, reports, and appeals."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.deps import get_current_member
from app.core.rate_limit import posting_limiter
from app.db.models import (
    Circle,
    CircleMembership,
    Member,
    ModerationRecord,
    Post,
    PollVote,
    PostReaction,
    PostReport,
    ReferralService,
    VettedGuidanceDoc,
)
from app.db.session import get_db
from app.schemas.circles import (
    AppealRequest,
    CircleMatchRequest,
    CircleMatchResponse,
    CircleOut,
    CircleSuggestionOut,
    PostCreateRequest,
    PostOut,
    PostSubmitResponse,
    PollVoteRequest,
    PrivateCrisisGuidance,
    ReactRequest,
    ReportRequest,
)
from app.services.analytics import record_anonymized_event
from app.services.moderation import evaluate_post_content
from app.services.pii import scan_and_scrub_pii

router = APIRouter(tags=["circles"])

_CRISIS_TITLES = {
    "en": "Private Support & Safe Steps",
    "am": "ሚስጥራዊ ድጋፍ እና ደህንነታቸው የተጠበቀ እርምጃዎች",
    "om": "Deeggarsa Iccitii fi Tarkaanfiiwwan Nageenyaa",
    "ti": "ምስጢራዊ ደገፍን ውሑሳት ስጉምትታትን",
    "so": "Taageero Qarsoodi ah iyo Tallaabooyin Badbaado",
}


def _purge_expired_posts(db: Session) -> None:
    now = datetime.now(timezone.utc)
    expired_ids = list(
        db.scalars(select(Post.id).where(Post.expires_at.is_not(None), Post.expires_at <= now)).all()
    )
    if not expired_ids:
        return
    # Delete replies before parents and delete dependent rows explicitly so SQLite and Postgres
    # cascade cleanly without ORM StaleDataError when parent and child expire together.
    expired_posts = db.scalars(select(Post).where(Post.id.in_(expired_ids))).all()
    ordered = sorted(expired_posts, key=lambda p: 0 if p.parent_post_id else 1)
    for post in ordered:
        db.delete(post)
        db.flush()
    db.commit()


def _reaction_counts(db: Session, post_id: str) -> dict[str, int]:
    rows = db.execute(
        select(PostReaction.reaction, func.count(PostReaction.id))
        .where(PostReaction.post_id == post_id)
        .group_by(PostReaction.reaction)
    ).all()
    return {reaction: int(cnt) for reaction, cnt in rows}


def _to_post_out(db: Session, post: Post, viewer_id: str | None = None) -> PostOut:
    poll_options = post.poll_options or []
    poll_counts = [0] * len(poll_options)
    my_vote = None
    if post.kind == "poll":
        vote_rows = db.execute(
            select(PollVote.option_index, func.count(PollVote.id))
            .where(PollVote.post_id == post.id)
            .group_by(PollVote.option_index)
        ).all()
        for option_index, count in vote_rows:
            if 0 <= option_index < len(poll_counts):
                poll_counts[option_index] = int(count)
        if viewer_id:
            own_vote = db.scalar(
                select(PollVote).where(PollVote.post_id == post.id, PollVote.member_id == viewer_id)
            )
            my_vote = own_vote.option_index if own_vote else None
    reply_count = int(db.scalar(
        select(func.count(Post.id)).where(
            Post.parent_post_id == post.id,
            Post.status == "published",
            or_(Post.expires_at.is_(None), Post.expires_at > datetime.now(timezone.utc)),
        )
    ) or 0)
    return PostOut(
        id=post.id,
        circle_id=post.circle_id,
        parent_post_id=post.parent_post_id,
        author_handle=post.author_handle,
        author_helper_role=post.author_helper_role,
        body=post.body,
        kind=post.kind,
        poll_options=poll_options,
        poll_vote_counts=poll_counts,
        my_poll_vote=my_vote,
        reply_count=reply_count,
        language=post.language,
        status=post.status,
        expires_at=post.expires_at.isoformat() if post.expires_at else None,
        created_at=post.created_at.isoformat(),
        reactions=_reaction_counts(db, post.id),
    )


def _build_private_crisis_guidance(
    db: Session,
    *,
    signals: List[str],
    language: str,
) -> PrivateCrisisGuidance:
    lang = language if language in ("am", "om", "ti", "so", "en") else "en"
    topic = "blackmail"
    if "stalking" in signals and "blackmail" not in signals:
        topic = "stalking"
    elif "ncii" in signals and "blackmail" not in signals:
        topic = "ncii"

    doc = db.scalar(select(VettedGuidanceDoc).where(VettedGuidanceDoc.topic == topic))
    if not doc:
        doc = db.scalar(select(VettedGuidanceDoc))

    steps = (doc.body.get(lang) or doc.body.get("en", [])) if doc else [
        "Do not pay or comply with demands.",
        "Save screenshots with dates and usernames safely.",
        "Secure your accounts with new passwords and 2FA.",
    ]

    relevant_categories = {"legal_aid", "psychosocial"}
    if "physical_violence" in signals:
        relevant_categories.add("emergency")
    refs = db.scalars(select(ReferralService).where(ReferralService.category.in_(relevant_categories))).all()
    formatted_refs = [
        {
            "id": r.id,
            "name": r.name,
            "category": r.category,
            "phone": r.phone,
            "availability": r.availability,
            "last_verified_at": r.last_verified_at,
            "description": r.descriptions.get(lang) or r.descriptions.get("en", ""),
        }
        for r in refs
    ]

    return PrivateCrisisGuidance(
        detected_signals=signals,
        title=_CRISIS_TITLES.get(lang, _CRISIS_TITLES["en"]),
        safe_steps=steps,
        referrals=formatted_refs,
        offer_helper_handoff=True,
        disclaimer="Visible only to you (never posted to the circle). You control whether to contact a service or share anything with a helper.",
    )


def _build_circle_suggestions(
    db: Session,
    *,
    member_id: str,
    slugs: List[str],
    language: str,
    reason: str,
    exclude_circle_id: str | None = None,
) -> List[CircleSuggestionOut]:
    if not slugs:
        return []
    lang = language if language in ("am", "om", "ti", "so", "en") else "en"
    circles = db.scalars(select(Circle).where(Circle.slug.in_(slugs))).all()
    by_slug = {c.slug: c for c in circles}
    joined_ids = set(
        db.scalars(select(CircleMembership.circle_id).where(CircleMembership.member_id == member_id)).all()
    )
    ordered: List[CircleSuggestionOut] = []
    for slug in slugs:
        c = by_slug.get(slug)
        if not c or (exclude_circle_id and c.id == exclude_circle_id):
            continue
        ordered.append(
            CircleSuggestionOut(
                id=c.id,
                slug=c.slug,
                topic=c.topic,
                title=c.titles.get(lang) or c.titles.get("en", c.slug),
                description=c.descriptions.get(lang) or c.descriptions.get("en", ""),
                is_helper_hosted=c.is_helper_hosted,
                is_joined=c.id in joined_ids,
                reason=reason,
            )
        )
    return ordered


@router.get("/circles", response_model=List[CircleOut])
def list_circles(
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> List[CircleOut]:
    _purge_expired_posts(db)
    circles = db.scalars(select(Circle)).all()
    joined_ids = set(
        db.scalars(select(CircleMembership.circle_id).where(CircleMembership.member_id == member.id)).all()
    )
    now = datetime.now(timezone.utc)
    result: List[CircleOut] = []
    for c in circles:
        cnt = db.scalar(
            select(func.count(Post.id)).where(
                Post.circle_id == c.id,
                Post.status == "published",
                or_(Post.expires_at.is_(None), Post.expires_at > now),
            )
        )
        result.append(
            CircleOut(
                id=c.id,
                slug=c.slug,
                topic=c.topic,
                titles=c.titles,
                descriptions=c.descriptions,
                is_helper_hosted=c.is_helper_hosted,
                is_joined=c.id in joined_ids,
                post_count=int(cnt or 0),
            )
        )
    return result


@router.post("/circles/match", response_model=CircleMatchResponse)
def match_circles_endpoint(
    payload: CircleMatchRequest,
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> CircleMatchResponse:
    """Analyze member situation (Groq-first with failover) and suggest matching circles + safe steps."""
    posting_limiter.check(f"match:{member.id}")
    lang = payload.language or member.preferred_language
    pii = scan_and_scrub_pii(payload.situation)
    eval_result = evaluate_post_content(
        payload.situation,
        preferred_language=lang,
        confirm_self_pii=True,
    )
    response_lang = (
        eval_result.language
        if eval_result.language in ("am", "om", "ti", "so", "en")
        else lang
    )
    suggested = _build_circle_suggestions(
        db,
        member_id=member.id,
        slugs=eval_result.suggested_circle_slugs,
        language=response_lang,
        reason=eval_result.circle_suggestion_reason,
    )
    crisis_guidance = _build_private_crisis_guidance(
        db,
        signals=eval_result.crisis_signals or ["rights_and_privacy"],
        language=response_lang,
    )
    return CircleMatchResponse(
        language=eval_result.language,
        categories=eval_result.categories,
        crisis_signals=eval_result.crisis_signals,
        severity=eval_result.severity,
        model_used=eval_result.model_used,
        suggested_circles=suggested,
        safe_suggestions=crisis_guidance.safe_steps[:4],
        pii_warnings=pii.self_identifying_warnings,
    )


@router.post("/circles/{circle_id}/join", status_code=status.HTTP_200_OK)
def join_circle(
    circle_id: str,
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> dict:
    circle = db.get(Circle, circle_id)
    if not circle:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Circle not found.")
    existing = db.scalar(
        select(CircleMembership).where(
            CircleMembership.circle_id == circle_id,
            CircleMembership.member_id == member.id,
        )
    )
    if not existing:
        db.add(CircleMembership(circle_id=circle_id, member_id=member.id))
        db.commit()
    return {"joined": True, "circle_id": circle_id}


@router.get("/circles/{circle_id}/posts", response_model=List[PostOut])
def list_circle_posts(
    circle_id: str,
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> List[PostOut]:
    _purge_expired_posts(db)
    circle = db.get(Circle, circle_id)
    if not circle:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Circle not found.")
    membership = db.scalar(
        select(CircleMembership).where(
            CircleMembership.circle_id == circle_id,
            CircleMembership.member_id == member.id,
        )
    )
    if not membership:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Join this circle to read its conversations.",
        )
    now = datetime.now(timezone.utc)
    posts = db.scalars(
        select(Post)
        .where(
            Post.circle_id == circle_id,
            Post.status == "published",
            or_(Post.expires_at.is_(None), Post.expires_at > now),
        )
        .order_by(Post.created_at.desc())
    ).all()
    return [_to_post_out(db, p, member.id) for p in posts]


@router.get("/circles/my-posts", response_model=List[PostOut])
def list_my_posts(
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> List[PostOut]:
    """Let a member inspect her own posts (including held_review / auto_hidden to appeal per FR-9.3)."""
    _purge_expired_posts(db)
    posts = db.scalars(
        select(Post).where(Post.author_id == member.id).order_by(Post.created_at.desc())
    ).all()
    return [_to_post_out(db, p, member.id) for p in posts]


@router.post("/circles/{circle_id}/posts", response_model=PostSubmitResponse)
def create_circle_post(
    circle_id: str,
    payload: PostCreateRequest,
    request: Request,
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> PostSubmitResponse:
    posting_limiter.check(f"post:{member.id}")

    circle = db.get(Circle, circle_id)
    if not circle:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Circle not found.")

    if payload.has_image_attachment:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image posting is disabled in circles to prevent non-consensual imagery risk (FR-2.6).",
        )

    membership = db.scalar(
        select(CircleMembership).where(
            CircleMembership.circle_id == circle_id,
            CircleMembership.member_id == member.id,
        )
    )
    if not membership:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please join the circle before posting (FR-2.2).",
        )

    if payload.parent_post_id:
        parent = db.get(Post, payload.parent_post_id)
        if not parent or parent.circle_id != circle_id or parent.status != "published":
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Parent post not found.")
        if payload.kind != "discussion" or payload.poll_options:
            raise HTTPException(status_code=400, detail="Replies must be text messages.")

    poll_options = [option.strip() for option in payload.poll_options]
    if payload.kind == "poll":
        if not 2 <= len(poll_options) <= 5 or any(not option or len(option) > 80 for option in poll_options):
            raise HTTPException(status_code=400, detail="Polls need 2 to 5 choices, each 1 to 80 characters.")
        if len({option.casefold() for option in poll_options}) != len(poll_options):
            raise HTTPException(status_code=400, detail="Poll choices must be different.")
    elif poll_options:
        raise HTTPException(status_code=400, detail="Only polls can have choices.")

    created_at = member.created_at
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    account_age_hours = max(0.0, (datetime.now(timezone.utc) - created_at).total_seconds() / 3600.0)
    recent_flagged = int(
        db.scalar(
            select(func.count(Post.id)).where(
                Post.author_id == member.id,
                Post.status.in_(("held_review", "auto_hidden", "removed")),
            )
        )
        or 0
    )

    analysis_text = payload.body + ("\n" + "\n".join(poll_options) if poll_options else "")
    eval_result = evaluate_post_content(
        analysis_text,
        preferred_language=member.preferred_language,
        confirm_self_pii=payload.confirm_self_pii,
        account_age_hours=account_age_hours,
        recent_flagged_count=recent_flagged,
    )

    crisis_guidance = None
    if eval_result.crisis_signals:
        crisis_guidance = _build_private_crisis_guidance(
            db,
            signals=eval_result.crisis_signals,
            language=eval_result.language if eval_result.language in ("am", "om", "ti", "so", "en") else member.preferred_language,
        )
        for sig in eval_result.crisis_signals:
            record_anonymized_event(
                db,
                abuse_type=sig,
                language=eval_result.language,
                region_band=member.region_band,
                member_id=member.id,
            )

    if eval_result.action == "warn_self_pii":
        redacted_preview = scan_and_scrub_pii(payload.body).redacted_text
        redacted_poll_options = [scan_and_scrub_pii(option).redacted_text for option in poll_options]
        db.commit()
        return PostSubmitResponse(
            action=eval_result.action,
            post_status="blocked",
            reason=eval_result.reason,
            self_pii_warnings=eval_result.self_pii_warnings,
            redacted_preview=redacted_preview,
            redacted_poll_options=redacted_poll_options,
            post=None,
            private_crisis_guidance=crisis_guidance,
        )

    if eval_result.action == "block_named_offender":
        record_anonymized_event(
            db,
            abuse_type="named_offender_blocked",
            language=eval_result.language,
            region_band=member.region_band,
            member_id=member.id,
        )
        db.commit()
        return PostSubmitResponse(
            action=eval_result.action,
            post_status="blocked",
            reason=eval_result.reason,
            self_pii_warnings=eval_result.self_pii_warnings,
            post=None,
            private_crisis_guidance=_build_private_crisis_guidance(
                db,
                signals=eval_result.crisis_signals or ["legal_aid"],
                language=member.preferred_language,
            ),
        )

    expires_at = (
        datetime.now(timezone.utc) + timedelta(hours=payload.disappear_after_hours)
        if payload.disappear_after_hours
        else None
    )

    post = Post(
        circle_id=circle_id,
        parent_post_id=payload.parent_post_id,
        author_id=member.id,
        author_handle=member.handle,
        author_helper_role=member.helper_role,
        body=payload.body,
        kind=payload.kind,
        poll_options=poll_options if payload.kind == "poll" else None,
        language=eval_result.language,
        status=eval_result.post_status,
        expires_at=expires_at,
    )
    db.add(post)
    db.flush()

    queue_status = "pending" if eval_result.post_status == "held_review" else "none"
    db.add(
        ModerationRecord(
            post_id=post.id,
            language=eval_result.language,
            script=eval_result.script,
            severity=eval_result.severity,
            confidence=eval_result.confidence,
            categories=eval_result.categories,
            crisis_signals=eval_result.crisis_signals,
            ai_reason=eval_result.reason,
            queue_status=queue_status,
            model_used=eval_result.model_used,
        )
    )

    for cat in eval_result.categories:
        if cat not in ("survivor_disclosure", "self_pii_risk"):
            record_anonymized_event(
                db,
                abuse_type=cat,
                language=eval_result.language,
                region_band=member.region_band,
                member_id=member.id,
            )

    db.commit()
    db.refresh(post)

    suggested = _build_circle_suggestions(
        db,
        member_id=member.id,
        slugs=eval_result.suggested_circle_slugs,
        language=eval_result.language if eval_result.language in ("am", "om", "ti", "so", "en") else member.preferred_language,
        reason=eval_result.circle_suggestion_reason,
        exclude_circle_id=circle_id,
    )

    return PostSubmitResponse(
        action=eval_result.action,
        post_status=eval_result.post_status,
        reason=eval_result.reason,
        self_pii_warnings=eval_result.self_pii_warnings,
        post=_to_post_out(db, post, member.id),
        private_crisis_guidance=crisis_guidance,
        suggested_circles=suggested,
    )


def _member_poll(db: Session, post_id: str, member_id: str) -> Post:
    post = db.get(Post, post_id)
    if not post or post.kind != "poll" or post.status != "published":
        raise HTTPException(status_code=404, detail="Poll not found.")
    if post.expires_at and post.expires_at.replace(tzinfo=post.expires_at.tzinfo or timezone.utc) <= datetime.now(timezone.utc):
        raise HTTPException(status_code=404, detail="Poll not found.")
    membership = db.scalar(select(CircleMembership).where(
        CircleMembership.circle_id == post.circle_id,
        CircleMembership.member_id == member_id,
    ))
    if not membership:
        raise HTTPException(status_code=403, detail="Join this circle to vote.")
    return post


@router.post("/posts/{post_id}/vote", response_model=PostOut)
def vote_in_poll(
    post_id: str,
    payload: PollVoteRequest,
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> PostOut:
    post = _member_poll(db, post_id, member.id)
    if payload.option_index >= len(post.poll_options or []):
        raise HTTPException(status_code=400, detail="Invalid poll choice.")
    vote = db.scalar(select(PollVote).where(PollVote.post_id == post_id, PollVote.member_id == member.id))
    if vote:
        vote.option_index = payload.option_index
    else:
        db.add(PollVote(post_id=post_id, member_id=member.id, option_index=payload.option_index))
    db.commit()
    return _to_post_out(db, post, member.id)


@router.delete("/posts/{post_id}/vote", response_model=PostOut)
def remove_poll_vote(
    post_id: str,
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> PostOut:
    post = _member_poll(db, post_id, member.id)
    vote = db.scalar(select(PollVote).where(PollVote.post_id == post_id, PollVote.member_id == member.id))
    if vote:
        db.delete(vote)
        db.commit()
    return _to_post_out(db, post, member.id)


@router.post("/posts/{post_id}/react", status_code=status.HTTP_200_OK)
def react_to_post(
    post_id: str,
    payload: ReactRequest,
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> dict:
    post = db.get(Post, post_id)
    if not post or post.status != "published":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found.")
    existing = db.scalar(
        select(PostReaction).where(
            PostReaction.post_id == post_id,
            PostReaction.member_id == member.id,
            PostReaction.reaction == payload.reaction,
        )
    )
    if not existing:
        db.add(PostReaction(post_id=post_id, member_id=member.id, reaction=payload.reaction))
        db.commit()
    return {"post_id": post_id, "reactions": _reaction_counts(db, post_id)}


@router.post("/posts/{post_id}/report", status_code=status.HTTP_201_CREATED)
def report_post(
    post_id: str,
    payload: ReportRequest,
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> dict:
    post = db.get(Post, post_id)
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found.")
    db.add(
        PostReport(
            post_id=post_id,
            reporter_id=member.id,
            reason_code=payload.reason_code,
            details=payload.details,
        )
    )
    record = db.scalar(select(ModerationRecord).where(ModerationRecord.post_id == post_id))
    if record and record.queue_status == "none":
        record.queue_status = "pending"
    elif not record:
        db.add(
            ModerationRecord(
                post_id=post_id,
                language=post.language,
                script="unknown",
                severity="medium",
                confidence=0.5,
                categories=[payload.reason_code],
                crisis_signals=[],
                ai_reason=f"Member report received: {payload.reason_code}",
                queue_status="pending",
                model_used="member-report",
            )
        )
    db.commit()
    return {"reported": True, "post_id": post_id}


@router.post("/posts/{post_id}/appeal", status_code=status.HTTP_200_OK)
def appeal_moderation(
    post_id: str,
    payload: AppealRequest,
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> dict:
    """FR-9.3: Let a member appeal an auto-hidden or held moderation decision."""
    post = db.get(Post, post_id)
    if not post or post.author_id != member.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found.")
    if post.status not in ("auto_hidden", "held_review"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only hidden or held posts can be appealed.")
    record = db.scalar(select(ModerationRecord).where(ModerationRecord.post_id == post_id))
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Moderation record not found.")
    record.appeal_status = "pending"
    record.appeal_note = payload.appeal_note
    record.queue_status = "pending"
    db.commit()
    return {"appealed": True, "post_id": post_id, "queue_status": record.queue_status}

