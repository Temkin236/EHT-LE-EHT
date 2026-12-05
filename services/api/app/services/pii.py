"""Deterministic local PII detector & scrubber (FR-3.4, PR-4, SD-3).

Runs locally before any text is sent to the hosted Gemini backend so phone numbers,
emails, handles, URLs, and self-identifying names/workplaces are stripped first.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import List

# Ethiopian mobile (+2519/7..., 09..., 07...) and generic phone sequences
_ETH_PHONE_RE = re.compile(r"(?<!\d)(?:\+?251[\s-]?[79]\d(?:[\s-]?\d){7}|0[79]\d(?:[\s-]?\d){7})(?!\d)")
_GENERIC_PHONE_RE = re.compile(r"(?<!\d)(?:\+?\d[\d\s-]{7,13}\d)(?!\d)")
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_URL_RE = re.compile(r"(?:https?://\S+|(?:t\.me|telegram\.me)/\S+)", re.IGNORECASE)
_AT_HANDLE_RE = re.compile(r"(?<!\w)@[A-Za-z0-9_]{3,32}\b")
_SELF_PLACE_RE = re.compile(r"\b(i\s+(?:work\s+at|live\s+in)\s+)([^\n,.!?;]+)", re.IGNORECASE)

# Self-disclosure patterns in English, Amharic (Ge'ez & Latin), Afaan Oromo, Tigrinya, Somali
_SELF_NAME_PATTERNS = [
    re.compile(r"\bmy name is\s+([A-Za-z]+(?:\s+[A-Za-z]+)?)", re.IGNORECASE),
    re.compile(r"(?:ስሜ|sime|simye)\s+([^\s,።.!?\n]+)", re.IGNORECASE),
    re.compile(r"\bmaqaan\s+koo\s+([A-Za-z]+)", re.IGNORECASE),
    re.compile(r"\bmagacaygu\s+waa\s+([A-Za-z]+)", re.IGNORECASE),
]

_SELF_CONTEXT_PATTERNS = [
    re.compile(r"(?:ስልኬ|ስልክ\s*ቁጥሬ|my\s+phone|my\s+number|bilbila\s+koo|telefoonkeyga)", re.IGNORECASE),
    re.compile(r"(?:እሰራለሁ|እኖራለሁ|i\s+work\s+at\s+\S+|i\s+live\s+in\s+\S+|keessan\s+jiraadha)", re.IGNORECASE),
]

# Third-party named offender / doxxing hints (FR-3.8)
_THIRD_PARTY_NAME_RE = re.compile(
    r"(?:የሚባል|ተብሎ\s+የሚጠራ|named\s+[A-Z][a-z]+\s+[A-Z][a-z]+|maqaa\s+isaa\s+[A-Z][a-z]+)",
    re.IGNORECASE,
)


@dataclass
class PiiScanResult:
    redacted_text: str
    found_types: List[str] = field(default_factory=list)
    self_identifying_warnings: List[str] = field(default_factory=list)
    contains_phone_or_contact: bool = False
    contains_self_disclosure: bool = False


def scan_and_scrub_pii(text: str) -> PiiScanResult:
    """Detect PII for FR-3.4 user warnings and strip identifiers before external AI calls (SD-3)."""
    redacted = text
    found: List[str] = []
    warnings: List[str] = []
    has_contact = False
    has_self = False

    if _ETH_PHONE_RE.search(redacted) or _GENERIC_PHONE_RE.search(redacted):
        found.append("phone_number")
        has_contact = True
        redacted = _ETH_PHONE_RE.sub("[PHONE]", redacted)
        redacted = _GENERIC_PHONE_RE.sub("[PHONE]", redacted)

    if _EMAIL_RE.search(redacted):
        found.append("email")
        has_contact = True
        redacted = _EMAIL_RE.sub("[EMAIL]", redacted)

    if _URL_RE.search(redacted):
        found.append("url_or_link")
        has_contact = True
        redacted = _URL_RE.sub("[LINK]", redacted)

    if _AT_HANDLE_RE.search(redacted):
        found.append("social_handle")
        has_contact = True
        redacted = _AT_HANDLE_RE.sub("[HANDLE]", redacted)

    for pattern in _SELF_NAME_PATTERNS:
        match = pattern.search(redacted)
        if match:
            found.append("self_name")
            has_self = True
            name_val = match.group(1)
            redacted = redacted.replace(name_val, "[NAME]")

    for pattern in _SELF_CONTEXT_PATTERNS:
        if pattern.search(text):
            if "self_contact_or_location" not in found:
                found.append("self_contact_or_location")
            has_self = True

    if _SELF_PLACE_RE.search(redacted):
        redacted = _SELF_PLACE_RE.sub(r"\1[PLACE]", redacted)
        found.append("self_contact_or_location")
        has_self = True

    if has_self or has_contact:
        if "phone_number" in found:
            warnings.append("A phone number can identify you or someone else. Remove it before posting publicly.")
        if "email" in found or "social_handle" in found:
            warnings.append("An email or @username could identify you or someone else in this community.")
        if "url_or_link" in found:
            warnings.append("A link may reveal an account, location, or private conversation. Check it before sharing.")
        if "self_name" in found or "self_contact_or_location" in found:
            warnings.append("Your message appears to mention your name, workplace, or area. Consider removing identifying details before posting.")

    return PiiScanResult(
        redacted_text=redacted,
        found_types=sorted(set(found)),
        self_identifying_warnings=warnings,
        contains_phone_or_contact=has_contact,
        contains_self_disclosure=bool(warnings),
    )
