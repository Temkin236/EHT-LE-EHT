"""Bounded, client-selected content for a transient incident report export."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class ReportEntry(BaseModel):
    platform: str = Field(min_length=1, max_length=80)
    occurred_at: datetime
    captured_at: datetime
    note: str = Field(default="", max_length=2000)
    file_name: str = Field(default="", max_length=200)
    file_sha256: str = Field(pattern=r"^[a-fA-F0-9]{64}$")
    hash_source: Literal["original_file", "submitted_text"]
    transcript: str = Field(default="", max_length=10000)
    categories: list[str] = Field(default_factory=list, max_length=12)
    crisis_signals: list[str] = Field(default_factory=list, max_length=8)
    severity: Literal["none", "low", "medium", "high"] = "none"
    document_worthy: bool | None = None


class IncidentReportRequest(BaseModel):
    summary: str = Field(min_length=1, max_length=2000)
    actions_taken: str = Field(default="", max_length=2000)
    transcript_mode: Literal["redacted", "original"] = "redacted"
    complaint_draft: str = Field(default="", max_length=4000)
    case_category: Literal["blackmail", "stalking", "ncii", "rights_and_privacy"] = "rights_and_privacy"
    entries: list[ReportEntry] = Field(min_length=1, max_length=20)
