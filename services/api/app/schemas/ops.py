"""Schemas for moderation queue, actions, companion, helpers, analytics, and admin."""

from __future__ import annotations

from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class ModerationQueueItem(BaseModel):
    record_id: str
    post_id: str
    content: str
    language: str
    severity: str
    confidence: float
    categories: List[str]
    ai_reason: str
    queue_status: str
    appeal_status: str
    appeal_note: Optional[str] = None
    report_count: int
    report_reasons: List[str]
    created_at: str


class ModerationActionRequest(BaseModel):
    action: Literal["approve", "remove", "warn", "suspend", "escalate"]
    notes: Optional[str] = Field(default=None, max_length=500)


class AuditLogOut(BaseModel):
    id: str
    actor_id: str
    actor_role: str
    action: str
    target_type: str
    target_id: str
    notes: Optional[str] = None
    created_at: str


class CompanionHistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(min_length=1, max_length=2000)


class CompanionChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    language: Literal["am", "om", "ti", "so", "en"] = "am"
    history: List[CompanionHistoryItem] = Field(default_factory=list, max_length=12)


class CompanionChatResponse(BaseModel):
    reply: str
    safe_steps: List[str]
    cited_guidance: List[dict]
    referrals: List[dict]
    limitations_notice: str
    model_used: str
    language: str = "am"


class ConsultationCreateRequest(BaseModel):
    category: Literal["blackmail", "stalking", "ncii", "legal_aid", "counseling", "workplace"]
    preferred_language: Literal["am", "om", "ti", "so", "en"] = "am"
    shared_note: Optional[str] = Field(default=None, max_length=1500)
    opt_in_confirmed: bool


class ConsultationRespondRequest(BaseModel):
    response_text: str = Field(min_length=2, max_length=2000)
    status: Literal["assigned", "closed"] = "assigned"


class ConsultationOut(BaseModel):
    id: str
    member_handle: str
    category: str
    preferred_language: str
    shared_note: Optional[str] = None
    opt_in_confirmed: bool
    status: str
    helper_response: Optional[str] = None
    created_at: str


class AnalyticsCellOut(BaseModel):
    event_date: str
    abuse_type: str
    language: str
    region_band: str
    event_count: int
    distinct_members: int


class AnalyticsTrendsResponse(BaseModel):
    min_group_size: int
    suppressed_cells: int
    cells: List[AnalyticsCellOut]


class HelperOnboardRequest(BaseModel):
    handle: str = Field(min_length=3, max_length=64)
    organization_name: str = Field(min_length=2, max_length=120)
    helper_role: Literal["counselor", "legal_aid", "ngo_rep"]
    secret: str = Field(min_length=6, max_length=128)


class VouchTokenCreateRequest(BaseModel):
    organization_name: str = Field(min_length=2, max_length=120)
    code: Optional[str] = Field(default=None, min_length=6, max_length=64)

