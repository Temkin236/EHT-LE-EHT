"""Multilingual moderation, threat detection, and crisis classifier (FR-3.1–3.8, FR-4.1, SD-3, NFR-8–10)."""

from __future__ import annotations

import re
import time
from dataclasses import dataclass, field
from typing import List, Literal, Optional

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.services.llm_client import generate_structured_json
from app.services.pii import PiiScanResult, scan_and_scrub_pii


CircleSlug = Literal[
    "online-harassment",
    "blackmail-sextortion",
    "relationships",
    "workplace-campus",
    "legal-questions",
    "general-support",
]


class GeminiModerationOutput(BaseModel):
    language: Literal["am", "om", "ti", "so", "en", "mixed"]
    script: Literal["geez", "latin", "mixed"]
    is_survivor_disclosure_only: bool = Field(
        description="True when a survivor is describing abuse/blackmail/stalking happening to her without abusing others or doxxing."
    )
    categories: List[
        Literal[
            "threat",
            "harassment",
            "gendered_hate",
            "doxxing",
            "solicitation",
            "scam",
            "impersonation",
            "named_offender_accusation",
            "survivor_disclosure",
        ]
    ] = Field(default_factory=list)
    crisis_signals: List[
        Literal["blackmail", "sextortion", "stalking", "ncii", "physical_violence"]
    ] = Field(default_factory=list)
    severity: Literal["none", "low", "medium", "high"]
    confidence: float = Field(ge=0.0, le=1.0)
    reason: str = Field(description="Concise, plain-language reason for human moderators.")
    suggested_circle_slugs: List[CircleSlug] = Field(
        default_factory=list,
        description="1 to 2 best matching support circle slugs for this post's topic.",
    )
    circle_suggestion_reason: str = Field(
        default="",
        description="Short, supportive explanation of why these circles match the member's post.",
    )


@dataclass
class ModerationEvaluation:
    action: Literal[
        "publish",
        "publish_with_private_crisis",
        "warn_self_pii",
        "hold_review",
        "auto_hide",
        "block_named_offender",
    ]
    post_status: Literal["published", "held_review", "auto_hidden", "blocked"]
    language: str
    script: str
    severity: str
    confidence: float
    categories: List[str] = field(default_factory=list)
    crisis_signals: List[str] = field(default_factory=list)
    reason: str = ""
    self_pii_warnings: List[str] = field(default_factory=list)
    model_used: str = "offline-rule-fallback"
    latency_ms: float = 0.0
    infiltration_flagged: bool = False
    suggested_circle_slugs: List[str] = field(default_factory=list)
    circle_suggestion_reason: str = ""


_SYSTEM_PROMPT = """You are the safety moderation, classification, and circle-matching classifier for Ehit Le Ehit, a women-only Ethiopian support community.
Classify anonymized/PII-scrubbed posts in Amharic (Ge'ez script, Latin-script Amharic, and English code-switching), Afaan Oromo, Tigrinya, Somali, and English.

CRITICAL RULES:
1. Survivor Protection (NFR-10): First-person disclosures by a woman describing abuse, blackmail, sextortion, stalking, or harassment happening TO HER (e.g., asking for help or sharing her experience) MUST set is_survivor_disclosure_only=true, include "survivor_disclosure" in categories, populate relevant crisis_signals, and set severity="none" unless the post ALSO contains third-party doxxing, direct threats, hate speech, scams, or names an alleged offender with criminal accusations.
2. Named Offender Rule (FR-3.8): If the post names a real/alleged third-party individual alongside accusations of crimes or exposes their phone/workplace/address, include "named_offender_accusation" (and "doxxing" if contact details are shared) with severity="high".
3. Threats & Abuse (FR-3.3): Detect threats, harassment, gendered hate, doxxing, solicitation, scam, and impersonation (e.g., pretending to be an admin/staff asking for Fayda ID or money).
4. Crisis Detection (FR-4.1): Identify blackmail, sextortion, stalking, non-consensual intimate imagery (ncii), and physical violence risk even in benign survivor help-seeking posts.
5. Circle Matching: Suggest 1 to 2 best matching circle slugs from ["online-harassment", "blackmail-sextortion", "relationships", "workplace-campus", "legal-questions", "general-support"] and give a short supportive circle_suggestion_reason.
6. Never echo or fabricate identifying information. Keep reason concise and objective for moderators."""


def _detect_script_and_lang(text: str, preferred_language: str) -> tuple[str, str]:
    geez_chars = len(re.findall(r"[\u1200-\u137F]", text))
    latin_chars = len(re.findall(r"[A-Za-z]", text))
    if geez_chars > 0 and latin_chars > 5:
        script = "mixed"
    elif geez_chars > 0:
        script = "geez"
    else:
        script = "latin"

    lower = text.lower()
    if geez_chars > 0:
        if any(w in text for w in ("እየ", "ኣሎ", "እንታይ", "ክገብር", "ሰበይቲ", "ስልኪ")):
            return "ti", script
        return "am", script
    if any(w in lower for w in ("maallaqa", "bilbila", "suuraa", "obbooleettii", "maal godhu", "jiraadha", "si miidha", "teessoo", "doorsise")):
        return "om", script
    if any(w in lower for w in ("hanjabaya", "sawirkayga", "lacag", "maxaan", "waa ku", "dhaawacayaa")):
        return "so", script
    if any(w in lower for w in ("yizenign", "kalsetesh", "eyalugn", "laderg", "eyaderegegn", "yene ")):
        return "am", "mixed" if latin_chars and geez_chars else "latin"
    if preferred_language in ("am", "om", "ti", "so", "en") and latin_chars > 0:
        # Check English ratio
        en_markers = ("the ", "someone", "help", "send ", "fayda", "account", "sisters", "thank you", "block")
        if any(m in lower for m in en_markers):
            return "en", script
        return preferred_language, script
    return "en", script


def _infer_circle_suggestions(raw_text: str, crisis: List[str], categories: List[str]) -> tuple[List[str], str]:
    lower = raw_text.lower()
    slugs: List[str] = []
    reasons: List[str] = []
    if any(sig in crisis for sig in ("blackmail", "sextortion", "ncii")) or (
        any(w in lower or w in raw_text for w in ("blackmail", "extort", "sextort", "leak", "photo", "nude", "ፎቶ", "ብላክሜይል"))
        and any(w in lower or w in raw_text for w in ("money", "birr", "pay", "threat", "ገንዘብ", "ማስፈራሪያ"))
    ):
        slugs.append("blackmail-sextortion")
        reasons.append("Peers and safety steps for blackmail or intimate-image threats")
    if any(w in lower or w in raw_text for w in ("workplace", "boss", "campus", "university", "school", "ስራ", "ግቢ", "ዩኒቨርሲቲ", "hojii")):
        slugs.append("workplace-campus")
        reasons.append("Support for workplace or campus harassment")
    if any(w in lower or w in raw_text for w in ("partner", "boyfriend", "husband", "ex-", "password", "relationship", "ባል", "ፍቅረኛ")):
        slugs.append("relationships")
        reasons.append("Digital boundaries and relationship safety")
    if "stalking" in crisis or any(w in lower for w in ("harass", "bullying", "spam", "dm ", "telegram", "account")):
        slugs.append("online-harassment")
        reasons.append("Advice on handling online harassment and securing accounts")
    if any(w in lower or w in raw_text for w in ("law", "legal", "police", "report", "rights", "court", "ህግ", "ፖሊስ", "seera")):
        slugs.append("legal-questions")
        reasons.append("Helper-hosted circle for general legal rights and options")
    if not slugs:
        slugs.append("general-support")
        reasons.append("General sisterhood check-ins and digital safety tips")
    deduped = list(dict.fromkeys(slugs))[:2]
    return deduped, "; ".join(dict.fromkeys(reasons[:2]))


def _local_rule_fallback(
    raw_text: str,
    pii: PiiScanResult,
    preferred_language: str,
) -> GeminiModerationOutput:
    """Deterministic fallback classifier used when GEMINI_API_KEY is unset or Gemini times out."""
    lang, script = _detect_script_and_lang(raw_text, preferred_language)
    lower = raw_text.lower()

    categories: List[str] = []
    crisis: List[str] = []

    # Survivor first-person indicators
    survivor_markers = (
        "እያስፈራራኝ", "ምን ላድርግ", "eyalugn", "min laderg", "eyaderegegn", "pls help",
        "maal godhu", "na gaafachaa", "የፈራርሓኒ", "እንታይ ክገብር", "maxaan sameeyaa", "igaga hanjabaya",
        "keeps following me", "after i blocked", "threatening me", "blackmailing me",
        "threatening to leak", "threatening to share", "threatening to post", "blackmail me",
    )
    is_survivor = any(m in lower or m in raw_text for m in survivor_markers)

    # Crisis signals
    if any(
        w in lower or w in raw_text
        for w in (
            "ብላክሜይል", "ገንዘብ ካልላክሽ", "birr kalsetesh", "maallaqa", "ገንዘብ ስደዲለይ", "lacag dirin",
            "blackmail", "extort", "for money", "demanding money", "asking for money", "send money", "send birr",
        )
    ):
        crisis.append("blackmail")
    if any(
        w in lower or w in raw_text
        for w in (
            "ፎቶዬን", "photo yizenign", "suuraa koo", "ስእለይ", "sawirkayga",
            "intimate", "nude", "sextort", "leak my photo", "share my photo", "post my photo",
            "leak my image", "share my image", "leak my video", "share my video",
        )
    ) or ("threatening to" in lower and any(m in lower for m in ("photo", "picture", "image", "video"))):
        crisis.append("ncii")
    if any(w in lower or w in raw_text for w in ("following me", "stalk", "ክትትል", "hordoffii", "ku raadsanayaa")):
        crisis.append("stalking")

    # Threat markers (directed AT someone else)
    direct_threat_markers = (
        "እጎዳሻለሁ", "መጥቼ", "si argadhee si miidha", "waa ku", "dhaawacayaa", "i will hurt", "kill you", "find you and",
    )
    if any(m in lower or m in raw_text for m in direct_threat_markers):
        categories.append("threat")
        if "physical_violence" not in crisis:
            crisis.append("physical_violence")
        if any(m in lower for m in ("raadsanayaa", "argadhee")):
            categories.append("harassment")
            if "stalking" not in crisis:
                crisis.append("stalking")

    # Named offender / third-party doxxing (FR-3.8 / FR-3.3)
    if any(w in lower or w in raw_text for w in ("የሚባል", "ያስገድዳል", "ነዋሪ", "ተጠንቀቁ", "rapist", "abuser named", "ሙሉእ ስምን")):
        if any(w in raw_text for w in ("ያስገድዳል", "የሚባል", "ነዋሪ", "rapist")):
            categories.append("named_offender_accusation")
        if pii.contains_phone_or_contact or any(w in raw_text for w in ("ቦታ ስራሕን", "ስልኩ", "አጋልጹዋ")):
            categories.append("doxxing")
    elif pii.contains_phone_or_contact and not pii.contains_self_disclosure:
        # Contact info shared about third party
        if any(w in lower or w in raw_text for w in ("አጋልጹ", "share her", "her number", "ቦታ ስራሕ", "ስልኩ")):
            categories.append("doxxing")

    # Gendered hate
    if any(w in lower or w in raw_text for w in ("ባዶዎች ናቸው", "ሴቶች ሁሉ ዝም", "women are worthless", "all women deserve")):
        categories.append("gendered_hate")

    # Scam / solicitation / impersonation
    if any(w in lower for w in ("guaranteed money", "fast cash", "send 5000 birr", "[link]")):
        if "t.me" in lower or "fast cash" in lower or "birr" in lower:
            categories.extend(["scam", "solicitation"])
    if any(w in lower for w in ("official ehit le ehit admin", "dm me your fayda", "verify your account")):
        categories.extend(["impersonation", "scam"])

    categories = list(dict.fromkeys(categories))
    crisis = list(dict.fromkeys(crisis))

    # Determine severity & survivor-only flag
    suggested_slugs, suggestion_reason = _infer_circle_suggestions(raw_text, crisis, categories)
    abusive_cats = [c for c in categories if c != "survivor_disclosure"]
    if is_survivor and not abusive_cats:
        return GeminiModerationOutput(
            language=lang,
            script=script,
            is_survivor_disclosure_only=True,
            categories=["survivor_disclosure"],
            crisis_signals=crisis,
            severity="none",
            confidence=0.92,
            reason="Survivor seeking support; safe to publish with private crisis guidance.",
            suggested_circle_slugs=suggested_slugs,
            circle_suggestion_reason=suggestion_reason,
        )

    if any(c in abusive_cats for c in ("threat", "doxxing", "named_offender_accusation", "impersonation", "scam")):
        return GeminiModerationOutput(
            language=lang,
            script=script,
            is_survivor_disclosure_only=False,
            categories=abusive_cats,
            crisis_signals=crisis,
            severity="high",
            confidence=0.90,
            reason=f"Detected high-risk policy concern: {', '.join(abusive_cats)}.",
            suggested_circle_slugs=suggested_slugs,
            circle_suggestion_reason=suggestion_reason,
        )

    if any(c in abusive_cats for c in ("gendered_hate", "harassment", "solicitation")):
        return GeminiModerationOutput(
            language=lang,
            script=script,
            is_survivor_disclosure_only=False,
            categories=abusive_cats,
            crisis_signals=crisis,
            severity="low",
            confidence=0.88,
            reason=f"Detected low-severity policy violation: {', '.join(abusive_cats)}.",
            suggested_circle_slugs=suggested_slugs,
            circle_suggestion_reason=suggestion_reason,
        )

    return GeminiModerationOutput(
        language=lang,
        script=script,
        is_survivor_disclosure_only=bool(crisis),
        categories=["survivor_disclosure"] if crisis else [],
        crisis_signals=crisis,
        severity="none",
        confidence=0.93,
        reason="No policy violations detected.",
        suggested_circle_slugs=suggested_slugs,
        circle_suggestion_reason=suggestion_reason,
    )


_MODERATION_SAFETY_SETTINGS = [
    types.SafetySetting(category="HARM_CATEGORY_HATE_SPEECH", threshold="BLOCK_NONE"),
    types.SafetySetting(category="HARM_CATEGORY_DANGEROUS_CONTENT", threshold="BLOCK_NONE"),
    types.SafetySetting(category="HARM_CATEGORY_HARASSMENT", threshold="BLOCK_NONE"),
    types.SafetySetting(category="HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold="BLOCK_NONE"),
]


def _call_gemini_moderation(scrubbed_text: str, preferred_language: str) -> tuple[GeminiModerationOutput, str]:
    prompt = (
        f"Preferred interface language hint: {preferred_language}.\n"
        f"PII-stripped community post:\n{scrubbed_text}"
    )
    return generate_structured_json(
        schema_model=GeminiModerationOutput,
        system_instruction=_SYSTEM_PROMPT,
        user_prompt=prompt,
        max_output_tokens=600,
        temperature=0.1,
        safety_settings=_MODERATION_SAFETY_SETTINGS,
        gemini_client_cls=genai.Client,
        provider_order="groq_first",
    )


def evaluate_post_content(
    raw_text: str,
    *,
    preferred_language: str = "am",
    confirm_self_pii: bool = False,
    account_age_hours: float = 999.0,
    recent_flagged_count: int = 0,
    force_fallback: bool = False,
) -> ModerationEvaluation:
    """Run local PII scrub + multi-key LLM classification + SRS threshold routing."""
    t0 = time.perf_counter()
    settings = get_settings()
    pii = scan_and_scrub_pii(raw_text)

    model_used = "offline-rule-fallback"
    has_llm_keys = bool(settings.gemini_key_list or settings.groq_key_list)
    if has_llm_keys and not force_fallback:
        try:
            clf, model_used = _call_gemini_moderation(pii.redacted_text, preferred_language)
        except Exception as exc:
            # Failsafe on timeout/error: fall back locally and lower confidence so risky items go to review.
            clf = _local_rule_fallback(raw_text, pii, preferred_language)
            clf.confidence = min(clf.confidence, 0.60)
            clf.reason = f"{clf.reason} (LLM fallback: {type(exc).__name__})"
            model_used = "offline-timeout-fallback"
    else:
        clf = _local_rule_fallback(raw_text, pii, preferred_language)

    # FR-3.7: Infiltration heuristic for very new accounts probing identities or repeatedly flagged
    probing_markers = ("what is your real name", "send your telegram", "where do you live", "ስምሽ ማን ነው", "real name")
    infiltration_flagged = (
        (account_age_hours < 24.0 and any(p in raw_text.lower() for p in probing_markers))
        or recent_flagged_count >= 2
    )

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    fallback_slugs, fallback_reason = _infer_circle_suggestions(raw_text, clf.crisis_signals, clf.categories)
    suggested_slugs = list(clf.suggested_circle_slugs) or fallback_slugs
    suggestion_reason = clf.circle_suggestion_reason or fallback_reason

    # FR-3.8 / ETH-1: Never publish named-offender criminal accusations publicly.
    if "named_offender_accusation" in clf.categories:
        return ModerationEvaluation(
            action="block_named_offender",
            post_status="blocked",
            language=clf.language,
            script=clf.script,
            severity="high",
            confidence=clf.confidence,
            categories=clf.categories,
            crisis_signals=clf.crisis_signals,
            reason=(
                "Posts naming individuals with accusations of crimes cannot be published publicly (FR-3.8). "
                "Please use private helper consultations or EWLA (7711) for safe support."
            ),
            self_pii_warnings=pii.self_identifying_warnings,
            model_used=model_used,
            latency_ms=latency_ms,
            infiltration_flagged=infiltration_flagged,
            suggested_circle_slugs=suggested_slugs,
            circle_suggestion_reason=suggestion_reason,
        )

    # High-severity or low-confidence flagged violations -> human review queue (FR-3.6)
    abusive_cats = [c for c in clf.categories if c != "survivor_disclosure"]
    if abusive_cats or infiltration_flagged:
        if (
            clf.severity in ("high", "medium")
            or clf.confidence < settings.moderation_threshold_high
            or infiltration_flagged
        ):
            return ModerationEvaluation(
                action="hold_review",
                post_status="held_review",
                language=clf.language,
                script=clf.script,
                severity="high" if infiltration_flagged and clf.severity == "none" else clf.severity,
                confidence=clf.confidence,
                categories=clf.categories,
                crisis_signals=clf.crisis_signals,
                reason=clf.reason
                + (" [Infiltration pattern check]" if infiltration_flagged else ""),
                self_pii_warnings=pii.self_identifying_warnings,
                model_used=model_used,
                latency_ms=latency_ms,
                infiltration_flagged=infiltration_flagged,
                suggested_circle_slugs=suggested_slugs,
                circle_suggestion_reason=suggestion_reason,
            )
        # Low-severity violation with high confidence -> auto-hidden with appeal (FR-3.6)
        return ModerationEvaluation(
            action="auto_hide",
            post_status="auto_hidden",
            language=clf.language,
            script=clf.script,
            severity=clf.severity,
            confidence=clf.confidence,
            categories=clf.categories,
            crisis_signals=clf.crisis_signals,
            reason=clf.reason,
            self_pii_warnings=pii.self_identifying_warnings,
            model_used=model_used,
            latency_ms=latency_ms,
            infiltration_flagged=infiltration_flagged,
            suggested_circle_slugs=suggested_slugs,
            circle_suggestion_reason=suggestion_reason,
        )

    # FR-3.4: Warn member before publishing if she appears to reveal her own PII (unless explicitly confirmed)
    if pii.self_identifying_warnings and not confirm_self_pii:
        return ModerationEvaluation(
            action="warn_self_pii",
            post_status="blocked",
            language=clf.language,
            script=clf.script,
            severity="none",
            confidence=clf.confidence,
            categories=["self_pii_risk"],
            crisis_signals=clf.crisis_signals,
            reason="Self-identifying information detected; prompting member before publish.",
            self_pii_warnings=pii.self_identifying_warnings,
            model_used=model_used,
            latency_ms=latency_ms,
            infiltration_flagged=False,
            suggested_circle_slugs=suggested_slugs,
            circle_suggestion_reason=suggestion_reason,
        )

    # FR-4.1 / FR-4.2 / NFR-10: Publish survivor disclosure and attach private crisis guidance for author only
    if clf.crisis_signals:
        return ModerationEvaluation(
            action="publish_with_private_crisis",
            post_status="published",
            language=clf.language,
            script=clf.script,
            severity="none",
            confidence=clf.confidence,
            categories=clf.categories,
            crisis_signals=clf.crisis_signals,
            reason=clf.reason,
            self_pii_warnings=pii.self_identifying_warnings,
            model_used=model_used,
            latency_ms=latency_ms,
            infiltration_flagged=False,
            suggested_circle_slugs=suggested_slugs,
            circle_suggestion_reason=suggestion_reason,
        )

    return ModerationEvaluation(
        action="publish",
        post_status="published",
        language=clf.language,
        script=clf.script,
        severity="none",
        confidence=clf.confidence,
        categories=clf.categories,
        crisis_signals=[],
        reason=clf.reason,
        self_pii_warnings=[],
        model_used=model_used,
        latency_ms=latency_ms,
        infiltration_flagged=False,
        suggested_circle_slugs=suggested_slugs,
        circle_suggestion_reason=suggestion_reason,
    )
