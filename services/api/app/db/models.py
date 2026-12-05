"""Relational ORM schema respecting Safe-by-Design separation (FR-1.4, FR-1.6, SD-1)."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import List, Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _new_id() -> str:
    return str(uuid.uuid4())


class VerificationRecord(Base):
    """Isolated verification registry (FR-1.4, FR-1.6, FR-1.9).

    Contains NO member_id FK, real name, phone number, ID number, or selfie image.
    """

    __tablename__ = "verification_records"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    id_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    method: Mapped[str] = mapped_column(String(32), nullable=False)
    eligibility_passed: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_revoked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    vouch_org_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class PartnerOrganization(Base):
    """Vetted partner NGOs / legal aid / counselor organizations."""

    __tablename__ = "partner_organizations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    org_type: Mapped[str] = mapped_column(String(40), nullable=False)  # ngo | legal_aid | un_agency | gov_analytics
    is_vetted: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class VouchToken(Base):
    """Single-use partner vouch token for women without a Fayda ID (FR-1.8, FR-11.9)."""

    __tablename__ = "vouch_tokens"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    partner_org_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("partner_organizations.id", ondelete="CASCADE"), nullable=False
    )
    is_redeemed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    issued_by_member_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class Member(Base):
    """Pseudonymous member/staff account (FR-1.3, FR-1.6). Never stores real name, phone, or GPS."""

    __tablename__ = "members"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    handle: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    role: Mapped[str] = mapped_column(
        String(32), default="member", nullable=False
    )  # member | helper | moderator | partner_analyst | admin
    preferred_language: Mapped[str] = mapped_column(String(8), default="am", nullable=False)
    region_band: Mapped[Optional[str]] = mapped_column(String(48), nullable=True)
    # Encrypted id_hash envelope used strictly during automated FR-1.9 revocation, never returned via API.
    revocation_token_enc: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # Blinded lookup hash from id_hash so verified returning members can sign back in cleanly.
    login_lookup_hash: Mapped[Optional[str]] = mapped_column(String(64), index=True, nullable=True)
    # Staff login / member recovery code hash (argon2).
    secret_hash: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # Hashed opaque refresh token + expiry for persistent session rotation.
    refresh_token_hash: Mapped[Optional[str]] = mapped_column(String(64), index=True, nullable=True)
    refresh_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    helper_org_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("partner_organizations.id", ondelete="SET NULL"), nullable=True
    )
    helper_role: Mapped[Optional[str]] = mapped_column(
        String(40), nullable=True
    )  # counselor | legal_aid | ngo_rep
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_suspended: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    infiltration_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class Circle(Base):
    """Topic-based private discussion circle (FR-2.1, FR-11.2)."""

    __tablename__ = "circles"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    topic: Mapped[str] = mapped_column(String(64), nullable=False)
    titles: Mapped[dict] = mapped_column(JSON, nullable=False)
    descriptions: Mapped[dict] = mapped_column(JSON, nullable=False)
    is_helper_hosted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    host_helper_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("members.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class CircleMembership(Base):
    __tablename__ = "circle_memberships"
    __table_args__ = (Index("ix_circle_member_unique", "circle_id", "member_id", unique=True),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    circle_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("circles.id", ondelete="CASCADE"), nullable=False
    )
    member_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("members.id", ondelete="CASCADE"), nullable=False
    )
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class Post(Base):
    """Anonymous circle post or reply (FR-2.2, FR-2.3)."""

    __tablename__ = "posts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    circle_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("circles.id", ondelete="CASCADE"), index=True, nullable=False
    )
    parent_post_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("posts.id", ondelete="CASCADE"), index=True, nullable=True
    )
    author_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("members.id", ondelete="CASCADE"), index=True, nullable=False
    )
    author_handle: Mapped[str] = mapped_column(String(64), nullable=False)
    author_helper_role: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    kind: Mapped[str] = mapped_column(String(16), default="discussion", nullable=False)
    poll_options: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    language: Mapped[str] = mapped_column(String(12), default="am", nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), default="published", index=True, nullable=False
    )  # published | held_review | auto_hidden | removed | blocked
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), index=True, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    moderation_records: Mapped[List["ModerationRecord"]] = relationship(
        back_populates="post", cascade="all, delete-orphan"
    )


class PostReaction(Base):
    __tablename__ = "post_reactions"
    __table_args__ = (Index("ix_reaction_unique", "post_id", "member_id", "reaction", unique=True),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    post_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("posts.id", ondelete="CASCADE"), nullable=False
    )
    member_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("members.id", ondelete="CASCADE"), nullable=False
    )
    reaction: Mapped[str] = mapped_column(String(24), nullable=False)  # support | hug | helpful
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class PollVote(Base):
    __tablename__ = "poll_votes"
    __table_args__ = (Index("ix_poll_vote_unique", "post_id", "member_id", unique=True),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    post_id: Mapped[str] = mapped_column(String(36), ForeignKey("posts.id", ondelete="CASCADE"), nullable=False)
    member_id: Mapped[str] = mapped_column(String(36), ForeignKey("members.id", ondelete="CASCADE"), nullable=False)
    option_index: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class PostReport(Base):
    """Member report on a post or member (FR-2.4)."""

    __tablename__ = "post_reports"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    post_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("posts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    reporter_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("members.id", ondelete="CASCADE"), nullable=False
    )
    reason_code: Mapped[str] = mapped_column(String(48), nullable=False)
    details: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class ModerationRecord(Base):
    """AI moderation classification & human review queue entry (FR-3.5, FR-9.1, FR-9.3)."""

    __tablename__ = "moderation_records"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    post_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("posts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    language: Mapped[str] = mapped_column(String(12), nullable=False)
    script: Mapped[str] = mapped_column(String(16), default="unknown", nullable=False)
    severity: Mapped[str] = mapped_column(String(16), nullable=False)  # none | low | medium | high
    confidence: Mapped[float] = mapped_column(Float, nullable=False)
    categories: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    crisis_signals: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    ai_reason: Mapped[str] = mapped_column(Text, nullable=False)
    queue_status: Mapped[str] = mapped_column(
        String(32), default="none", index=True, nullable=False
    )  # none | pending | escalated | resolved
    appeal_status: Mapped[str] = mapped_column(
        String(24), default="none", nullable=False
    )  # none | pending | accepted | rejected
    appeal_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    model_used: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    post: Mapped[Post] = relationship(back_populates="moderation_records")


class AuditLog(Base):
    """Immutable audit log for moderator actions, helper accesses, and admin actions (FR-9.2, FR-11.10, SEC-2)."""

    __tablename__ = "audit_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    actor_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    actor_role: Mapped[str] = mapped_column(String(32), nullable=False)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    target_type: Mapped[str] = mapped_column(String(32), nullable=False)
    target_id: Mapped[str] = mapped_column(String(64), nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class HelperConsultation(Base):
    """Structured member-consented helper handoff/consultation (SD-6, FR-4.5, FR-4.6, FR-11.3, FR-11.4)."""

    __tablename__ = "helper_consultations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    member_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("members.id", ondelete="CASCADE"), index=True, nullable=False
    )
    member_handle: Mapped[str] = mapped_column(String(64), nullable=False)
    helper_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("members.id", ondelete="SET NULL"), index=True, nullable=True
    )
    category: Mapped[str] = mapped_column(
        String(48), nullable=False
    )  # blackmail | stalking | ncii | legal_aid | counseling | workplace
    preferred_language: Mapped[str] = mapped_column(String(12), default="am", nullable=False)
    shared_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    opt_in_confirmed: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    status: Mapped[str] = mapped_column(
        String(24), default="open", nullable=False
    )  # open | assigned | closed
    helper_response: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class ReferralService(Base):
    """Curated GREEN service directory (FR-4.4, FR-11.5)."""

    __tablename__ = "referral_services"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False)
    phone: Mapped[str] = mapped_column(String(32), nullable=False)
    languages: Mapped[list] = mapped_column(JSON, nullable=False)
    availability: Mapped[str] = mapped_column(String(80), nullable=False)
    last_verified_at: Mapped[str] = mapped_column(String(24), nullable=False)
    verification_note: Mapped[str] = mapped_column(Text, nullable=False)
    descriptions: Mapped[dict] = mapped_column(JSON, nullable=False)


class VettedGuidanceDoc(Base):
    """Versioned, partner-reviewed guidance docs for AI Companion retrieval (FR-11.6, SD-9)."""

    __tablename__ = "vetted_guidance_docs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    topic: Mapped[str] = mapped_column(String(48), nullable=False)
    version: Mapped[str] = mapped_column(String(24), nullable=False)
    reviewed_by: Mapped[str] = mapped_column(String(160), nullable=False)
    last_verified_at: Mapped[str] = mapped_column(String(24), nullable=False)
    titles: Mapped[dict] = mapped_column(JSON, nullable=False)
    body: Mapped[dict] = mapped_column(JSON, nullable=False)
    referral_ids: Mapped[list] = mapped_column(JSON, nullable=False)


class AnalyticsEvent(Base):
    """Separate anonymized trend store (FR-8.1, FR-8.2, FR-8.3, SD-1).

    Uses one-way daily salted anon_member_bucket so COUNT(DISTINCT) checks k >= 10
    without storing member IDs, handles, or content.
    """

    __tablename__ = "analytics_events"
    __table_args__ = (Index("ix_analytics_dims", "event_date", "abuse_type", "language", "region_band"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    event_date: Mapped[str] = mapped_column(String(10), index=True, nullable=False)  # YYYY-MM-DD
    abuse_type: Mapped[str] = mapped_column(String(48), nullable=False)
    language: Mapped[str] = mapped_column(String(12), nullable=False)
    region_band: Mapped[str] = mapped_column(String(48), default="unspecified", nullable=False)
    anon_member_bucket: Mapped[str] = mapped_column(String(64), nullable=False)

