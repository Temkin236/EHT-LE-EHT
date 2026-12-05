"""Authentication and verification schemas (FR-1.1–FR-1.9, SD-3, SD-4)."""

from __future__ import annotations

import re
from typing import List, Literal, Optional
from pydantic import BaseModel, Field, field_validator

LanguageCode = Literal["am", "om", "ti", "so", "en"]
_FAYDA_ID_RE = re.compile(r"^\d{16}$")


def normalize_fayda_id(value: str) -> str:
    """Strip formatting spaces/hyphens and require an exact 16-digit Fayda number."""
    cleaned = re.sub(r"[\s-]+", "", value.strip())
    if not _FAYDA_ID_RE.fullmatch(cleaned):
        raise ValueError("Fayda number must be exactly 16 digits.")
    return cleaned


class DisclosureResponse(BaseModel):
    data_collected: List[str]
    discarded_immediately: List[str]
    encryption_scope: str
    ai_prototype_notice: str
    authority_disclosure_policy: str
    sandbox_mode: bool


class FaydaSandboxVerifyRequest(BaseModel):
    fayda_id: str = Field(min_length=16, max_length=24)
    selfie_confirmed: bool = True
    selfie_liveness_score: float = Field(default=0.95, ge=0.0, le=1.0)
    liveness_method: str = Field(default="mediapipe_face_landmarker", max_length=48)
    eligible_woman_or_girl: bool = True
    preferred_language: LanguageCode = "am"
    region_band: Optional[str] = Field(default=None, max_length=48)
    consent_accepted: bool

    @field_validator("fayda_id")
    @classmethod
    def _validate_fayda_id(cls, value: str) -> str:
        return normalize_fayda_id(value)


class PartnerVouchVerifyRequest(BaseModel):
    vouch_code: str = Field(min_length=4, max_length=64)
    preferred_language: LanguageCode = "am"
    region_band: Optional[str] = Field(default=None, max_length=48)
    consent_accepted: bool


class StaffLoginRequest(BaseModel):
    handle: str = Field(min_length=2, max_length=64)
    secret: str = Field(min_length=4, max_length=128)


class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(min_length=16, max_length=256)


class MemberLoginRequest(BaseModel):
    handle: str = Field(min_length=2, max_length=64)
    recovery_code: str = Field(min_length=6, max_length=128)


class FaydaSandboxLoginRequest(BaseModel):
    fayda_id: str = Field(min_length=16, max_length=24)
    selfie_confirmed: bool
    selfie_liveness_score: float = Field(ge=0.0, le=1.0)
    eligible_woman_or_girl: bool = True

    @field_validator("fayda_id")
    @classmethod
    def _validate_fayda_id(cls, value: str) -> str:
        return normalize_fayda_id(value)


class MemberPublicProfile(BaseModel):
    id: str
    handle: str
    role: str
    preferred_language: str
    region_band: Optional[str] = None
    helper_role: Optional[str] = None


class AuthSessionResponse(BaseModel):
    access_token: str
    refresh_token: Optional[str] = None
    recovery_code: Optional[str] = None
    token_type: str = "bearer"
    member: MemberPublicProfile


class RecoveryCodeResponse(BaseModel):
    handle: str
    recovery_code: str


class MemberExportResponse(BaseModel):
    member: MemberPublicProfile
    posts: list
    consultations: list
    note: str

