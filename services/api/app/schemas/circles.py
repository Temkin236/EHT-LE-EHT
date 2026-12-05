"""Schemas for circles, posts, crisis guidance, reactions, reports, and appeals."""

from __future__ import annotations

from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class CircleOut(BaseModel):
    id: str
    slug: str
    topic: str
    titles: Dict[str, str]
    descriptions: Dict[str, str]
    is_helper_hosted: bool
    is_joined: bool
    post_count: int


class PostCreateRequest(BaseModel):
    body: str = Field(min_length=1, max_length=3000)
    parent_post_id: Optional[str] = None
    confirm_self_pii: bool = False
    disappear_after_hours: Optional[int] = Field(default=None, ge=1, le=720)
    has_image_attachment: bool = False  # Enforced blocked in circles per FR-2.6


class PrivateCrisisGuidance(BaseModel):
    detected_signals: List[str]
    title: str
    safe_steps: List[str]
    referrals: List[dict]
    offer_helper_handoff: bool = True
    disclaimer: str


class PostOut(BaseModel):
    id: str
    circle_id: str
    parent_post_id: Optional[str] = None
    author_handle: str
    author_helper_role: Optional[str] = None
    body: str
    language: str
    status: str
    expires_at: Optional[str] = None
    created_at: str
    reactions: Dict[str, int] = Field(default_factory=dict)


class PostSubmitResponse(BaseModel):
    action: str
    post_status: str
    reason: str
    self_pii_warnings: List[str] = Field(default_factory=list)
    redacted_preview: Optional[str] = None
    post: Optional[PostOut] = None
    private_crisis_guidance: Optional[PrivateCrisisGuidance] = None


class ReactRequest(BaseModel):
    reaction: Literal["support", "hug", "helpful"] = "support"


class ReportRequest(BaseModel):
    reason_code: Literal["harassment", "threat", "doxxing", "impersonation", "scam", "offender_naming", "other"]
    details: Optional[str] = Field(default=None, max_length=500)


class AppealRequest(BaseModel):
    appeal_note: str = Field(min_length=5, max_length=1000)

