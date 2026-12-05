"""Dedicated AI evidence assessment and practical safety advice for the private vault."""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from typing import List, Literal

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.services.llm_client import generate_structured_json
from app.services.pii import PiiScanResult, scan_and_scrub_pii

logger = logging.getLogger(__name__)

EvidenceVerdict = Literal["benign_no_need", "needs_context", "document_recommended"]


class GeminiEvidenceOutput(BaseModel):
    verdict: EvidenceVerdict = Field(
        description=(
            "'benign_no_need' if ordinary/non-abusive (e.g. 'hello', casual chat, polite greeting with no threatening context); "
            "'needs_context' if ambiguous without context; "
            "'document_recommended' if it shows harassment, blackmail, stalking, threats, NCII, scams, impersonation, or unwanted contact."
        )
    )
    document_worthy: bool = Field(
        description="True ONLY if worth saving as evidence of abuse, harassment, coercion, threats, or unwanted contact."
    )
    report_recommended: bool = Field(
        description="True ONLY if the content warrants inclusion in an incident report."
    )
    categories: List[
        Literal[
            "blackmail",
            "sextortion",
            "stalking",
            "ncii",
            "harassment",
            "threat",
            "impersonation",
            "scam",
            "doxxing",
            "physical_violence",
            "non_abusive",
        ]
    ] = Field(default_factory=list)
    crisis_signals: List[
        Literal["blackmail", "sextortion", "stalking", "ncii", "physical_violence"]
    ] = Field(default_factory=list)
    severity: Literal["none", "low", "medium", "high"] = "none"
    confidence: float = Field(default=0.9, ge=0.0, le=1.0)
    reason: str = Field(
        description="Concise explanation of why this is or is not evidence of online abuse, written in the user's preferred language."
    )
    advice: str = Field(
        description=(
            "Direct, calm, practical advice in the user's preferred language. If benign, clearly tell her it does not need to be documented or reported, "
            "and explain what would make it relevant (such as repeated contact after blocking). If abusive, give tailored safety guidance."
        )
    )
    action_steps: List[str] = Field(
        default_factory=list,
        description="2 to 4 concise, practical next steps in the user's preferred language.",
    )


@dataclass
class EvidenceAssessmentResult:
    verdict: EvidenceVerdict
    document_worthy: bool
    report_recommended: bool
    categories: List[str] = field(default_factory=list)
    crisis_signals: List[str] = field(default_factory=list)
    severity: str = "none"
    confidence: float = 0.9
    reason: str = ""
    advice: str = ""
    action_steps: List[str] = field(default_factory=list)
    model_used: str = "offline-rule-fallback"


_EVIDENCE_SYSTEM_PROMPT = """You are the private Evidence & Digital Safety Advisor inside Ehit Le Ehit, helping women in Ethiopia decide whether a message or screenshot should be saved in their private evidence vault and giving clear, supportive advice.

CRITICAL CLASSIFICATION & ADVICE RULES:
1. Distinguish benign messages from actual abuse:
   - If the submitted message is an ordinary greeting or neutral non-abusive text (such as "hello", "hi", "hey", "how are you", "good morning", "ok", "thanks", "selam", "ሰላም", "akkam") AND the user's private note does NOT describe stalking, unwanted contact after blocking, threats, or coercion:
     * Set verdict="benign_no_need", document_worthy=false, report_recommended=false, severity="none", categories=["non_abusive"], crisis_signals=[].
     * In `reason` and `advice`, clearly reassure her that this message looks ordinary and non-abusive, so it does NOT need to be documented in her timeline or included in a report.
     * Also advise her briefly: if this message came from someone who keeps contacting her after she blocked them or told them to stop, she can add that detail in her private note or save the actual harassing messages instead.
2. Ambiguous / short fragments without harm or greeting:
   - If a short phrase is unclear on its own (e.g., "call me", "we need to talk", "answer me") without threatening wording or explanatory context in the note:
     * Set verdict="needs_context", document_worthy=false, report_recommended=false, severity="none".
     * Advise her to add a brief note explaining who sent it and what happened, or pair it with surrounding threatening/unwanted messages before saving or generating a report.
3. Genuine abuse, harassment, extortion, stalking, or coercion:
   - Detect blackmail/sextortion, threats, physical violence risk, non-consensual intimate content (ncii), cyberstalking/unwanted repeated contact after blocking, gendered harassment/insults, doxxing, impersonation, and scams in Amharic (Ge'ez & Latin transliteration), Afaan Oromo, Tigrinya, Somali, and English.
   - Set verdict="document_recommended", document_worthy=true, report_recommended=true, populate relevant categories and crisis_signals, and set severity ("low", "medium", or "high").
   - Give calm, practical, situation-specific `advice` and 2-4 `action_steps` (e.g. do not pay extortion or send intimate photos, keep unedited screenshots showing usernames/dates, turn on 2FA, contact EWLA 7711 or EliDA 9043 if she wants human help).
4. Language & Privacy:
   - Write `reason`, `advice`, and `action_steps` in the user's preferred language (`am`, `om`, `ti`, `so`, or `en`).
   - Input is PII-scrubbed; never invent names, phone numbers, legal findings, or claims that saving evidence proves legal admissibility."""

_MODERATION_SAFETY_SETTINGS = [
    types.SafetySetting(category="HARM_CATEGORY_HATE_SPEECH", threshold="BLOCK_NONE"),
    types.SafetySetting(category="HARM_CATEGORY_DANGEROUS_CONTENT", threshold="BLOCK_NONE"),
    types.SafetySetting(category="HARM_CATEGORY_HARASSMENT", threshold="BLOCK_NONE"),
    types.SafetySetting(category="HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold="BLOCK_NONE"),
]

_LANG_COPY = {
    "en": {
        "benign_reason": "This text looks like an ordinary greeting or neutral message with no harassment, threat, coercion, or abuse indicators.",
        "benign_advice": "You do not need to document this or generate an incident report for it. Save your timeline for messages that show harassment, threats, pressure, or boundary-crossing. If someone is repeatedly messaging you after being blocked or told to stop, mention that context in your note.",
        "benign_steps": [
            "Skip saving ordinary or friendly messages unless they are part of unwanted repeated contact.",
            "If this person is bypassing a block or harassing you elsewhere, describe that pattern in your note or upload the harassing messages.",
        ],
        "unclear_reason": "This short text does not contain clear abuse indicators or enough context on its own.",
        "unclear_advice": "On its own, this message would not explain an incident in a report. Add a brief note explaining who sent it and why it is concerning, or attach a fuller screenshot showing the surrounding conversation.",
        "unclear_steps": [
            "Add context in the private note (for example: repeated messages after asking them to stop).",
            "Include screenshots showing dates, usernames, or clearer threats if available.",
        ],
        "blackmail_advice": "Do not pay money or send more photos/videos—paying rarely stops blackmail. Keep unedited copies showing usernames, payment requests, and timestamps, secure your accounts with two-factor authentication, and reach out to EWLA (7711) or EliDA (9043) if you want confidential legal or emotional support.",
        "blackmail_steps": [
            "Do not send money, gifts, or additional photos/videos.",
            "Turn on two-factor authentication (2FA) and remove unfamiliar sessions in Telegram/email.",
            "Keep original screenshots safely; contact EWLA (7711) or EliDA (9043) for private guidance.",
        ],
        "stalking_advice": "Repeated unwanted monitoring, tracking, or contacting after you asked someone to stop is worth documenting. Keep dates, account handles, and screenshots showing the pattern, tighten privacy settings across platforms, and consider contacting support services if you feel unsafe.",
        "stalking_steps": [
            "Review device sessions, location sharing, and privacy settings on your phone and apps.",
            "Document each new unwanted contact or fake account with dates and screenshots.",
            "Consider speaking with a trusted person or calling EWLA (7711) / EliDA (9043).",
        ],
        "abuse_advice": "This message contains signs of online harassment, threats, or coercion and is worth keeping in your private timeline. Pause before replying, keep unedited screenshots showing usernames and dates, and block or mute the account once you have saved what you need.",
        "abuse_steps": [
            "Save unedited copies showing the sender handle, date, and full message before blocking.",
            "Avoid engaging in arguments that could escalate harassment.",
            "Reach out to EWLA (7711) or EliDA (9043) if you want legal or emotional support.",
        ],
    },
    "am": {
        "benign_reason": "ይህ ጽሑፍ የተለመደ ሰላምታ ወይም ተራ መልእክት ይመስላል፤ የትንኮሳ፣ የማስፈራሪያ ወይም የጥቃት ምልክት አልታየበትም።",
        "benign_advice": "ይህን መልእክት በማስረጃ መዝገብ ውስጥ ማስቀመጥ ወይም ሪፖርት ማዘጋጀት አያስፈልግም። ነገር ግን ይህ መልእክት ከከለከልሽው በኋላ በተደጋጋሚ የሚያስቸግር ሰው የላከው ከሆነ በማስታወሻው ላይ ግለጪው ወይም ትክክለኛውን የማስፈራሪያ መልእክት አስገቢ።",
        "benign_steps": [
            "ተራ እና ጉዳት የሌላቸውን መልእክቶች መመዝገብ አያስፈልግም።",
            "ከብሎክ በኋላ የሚደጋገም ችግር ከሆነ ሁኔታውን በማስታወሻው ላይ ጻፊ ወይም የጥቃቱን ቅጽበታዊ ገጽ እይታ አስገቢ።",
        ],
        "unclear_reason": "ይህ አጭር ጽሑፍ ብቻውን ግልጽ የጥቃት ወይም የትንኮሳ ምልክት አያሳይም።",
        "unclear_advice": "ብቻውን በሪፖርት ውስጥ ችግሩን ስለማያብራራ፣ ማን እንደላከው እና ለምን እንዳሳሰበሽ አጭር ማስታወሻ ጨምሪ ወይም ሙሉ ውይይቱን የሚያሳይ ምስል አስገቢ።",
        "unclear_steps": [
            "በግል ማስታወሻው ላይ ተጨማሪ ሁኔታን ግለጪ።",
            "ቀንና የተጠቃሚ ስም የሚያሳዩ ሙሉ መልእክቶችን አስቀምጪ።",
        ],
        "blackmail_advice": "ገንዘብ አትክፈዪ ወይም ተጨማሪ ፎቶ/ቪዲዮ አትላኪ። የላኪውን መለያ፣ ቀን እና መልእክቶች ሳይቆረጡ አስቀምጪ፣ ባለሁለት-ደረጃ ማረጋገጫ (2FA) አብሪ፣ እና ለነጻ የህግ ወይም የስነ-ልቦና ድጋፍ EWLA (7711) ወይም EliDA (9043) መደወል ትችያለሽ።",
        "blackmail_steps": [
            "ገንዘብ ወይም ተጨማሪ ምስል በፍጹም አትላኪ።",
            "የቴሌግራም እና የኢሜይል የደህንነት ቅንብሮችን (2FA) አጠናክሪ።",
            "ለምክር እና ድጋፍ EWLA (7711) ወይም EliDA (9043) አነጋግሪ።",
        ],
        "stalking_advice": "ካቆምሽ ወይም ከከለከልሽ በኋላ በተደጋጋሚ መከታተል እና መልእክት መላክ መመዝገብ ያለበት ጉዳይ ነው። ቀናትን እና መለያዎችን መዝግቢ፣ የግላዊነት ቅንብሮችን አጥብቂ።",
        "stalking_steps": [
            "የመለያ ግላዊነትን እና የመሣሪያ ግንኙነቶችን ፈትሺ።",
            "እያንዳንዱን ያልተፈለገ ግንኙነት ከቀን እና ከመለያ ስም ጋር አስቀምጪ።",
            "ስጋት ካለ EWLA (7711) ወይም EliDA (9043) ደውዪ።",
        ],
        "abuse_advice": "ይህ መልእክት የትንኮሳ ወይም የማስፈራሪያ ምልክቶች ስላሉት በግል የጊዜ መስመርሽ ውስጥ ማስቀመጥ ተገቢ ነው። ምላሽ ከመስጠትሽ በፊት ቆም ብለሽ አስቢ፤ ዋናውን መልእክት ካስቀመጥሽ በኋላ መለያውን ብሎክ ማድረግ ትችያለሽ።",
        "abuse_steps": [
            "ብሎክ ከማድረግሽ በፊት ስምና ቀን የሚታይበትን ቅጂ አስቀምጪ።",
            "ሁኔታውን ከሚያባብስ ክርክር ተቆጠቢ።",
            "ተጨማሪ ድጋፍ ከፈለግሽ EWLA (7711) ወይም EliDA (9043) አነጋግሪ።",
        ],
    },
}


def _copy_for_lang(lang: str) -> dict:
    return _LANG_COPY.get(lang, _LANG_COPY["en"])


_BENIGN_EXACT = {
    "hi", "hello", "hey", "hiya", "yo", "sup", "good morning", "good afternoon",
    "good evening", "good night", "morning", "how are you", "how r u", "hru",
    "ok", "okay", "k", "yes", "no", "thanks", "thank you", "thx", "ty",
    "welcome", "bye", "goodbye", "see you", "test", "testing", "123",
    "selam", "salam", "salaam", "akkam", "nagaa", "galatoomi", "nabad", "asc",
    "ሰላም", "ሰላም ነሽ", "እንዴት ነሽ", "እንደምን ነሽ", "አመሰግናለሁ", "እሺ", "ታዲያስ",
    "ሰላምታ", "ከመይ ኣለኺ", "የቐንየለይ", "ሕራይ",
}

_ABUSE_MARKERS = (
    # Blackmail / sextortion / NCII
    "blackmail", "extort", "sextort", "ransom", "send money", "send birr", "pay me",
    "demanding money", "asking for money", "leak your", "leak my", "share your photo",
    "share my photo", "post your photo", "post my photo", "intimate", "nude", "naked",
    "expose you", "ruin your life", "your family will see", "send pics", "video of you",
    "ብላክሜይል", "ገንዘብ ካልላክሽ", "ገንዘብ ስጪ", "ፎቶሽን", "ፎቶዬን", "ቪዲዮሽን",
    "እለጥፋለሁ", "አጋልጣለሁ", "birr kalsetesh", "maallaqa", "suuraa", "sawirkayga",
    "lacag", "ስእለይ", "ገንዘብ ስደዲለይ",
    # Stalking / unwanted repeated contact
    "stalk", "following me", "following you", "watching you", "i know where you live",
    "outside your", "find you", "block me", "blocked me", "new account", "fake account",
    "after i blocked", "won't leave me alone", "leave me alone", "stop messaging",
    "unwanted", "repeatedly", "track you", "tracking me", "ክትትል", "hordoffii",
    "ku raadsanayaa",
    # Threats / physical violence
    "kill you", "hurt you", "beat you", "rape", "attack you", "destroy you", "watch your back",
    "you will regret", "make you pay", "teach you a lesson", "i will find you",
    "እጎዳሻለሁ", "እገድልሻለሁ", "መጥቼ", "si miidha", "dhaawacayaa",
    # Harassment / insults / coercion / doxxing / scam / impersonation
    "harass", "threat", "abuse", "abusive", "bitch", "slut", "whore", "prostitute",
    "worthless", "stupid woman", "shut up", "kill yourself", "die", "idiot", "scam",
    "dox", "doxx", "address", "workplace", "fayda", "verify your account", "fast cash",
    "send your", "or else", "don't tell anyone", "dont tell anyone", "force you",
    "ማስፈራሪያ", "ስድብ", "ትንኮሳ", "ያስገድዳል", "አስገድዳለሁ", "hanjabaya", "doorsise",
)


def _normalize_simple(value: str) -> str:
    cleaned = re.sub(r"[^\w\s\u1200-\u137F]", " ", value.lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def _local_evidence_fallback(
    raw_text: str,
    note: str,
    pii: PiiScanResult,
    preferred_language: str,
) -> GeminiEvidenceOutput:
    """Deterministic fallback when LLM keys are unset or unavailable."""
    c = _copy_for_lang(preferred_language)
    combined = f"{raw_text}\n{note}".strip()
    lower_combined = combined.lower()
    norm_text = _normalize_simple(raw_text)
    norm_note = _normalize_simple(note)

    categories: List[str] = []
    crisis_signals: List[str] = []

    if any(w in lower_combined or w in combined for w in (
        "blackmail", "extort", "sextort", "send money", "send birr", "pay me",
        "demanding money", "asking for money", "ብላክሜይል", "ገንዘብ ካልላክሽ", "ገንዘብ ስጪ",
        "birr kalsetesh", "maallaqa", "lacag", "ገንዘብ ስደዲለይ",
    )):
        categories.append("blackmail")
        crisis_signals.append("blackmail")

    if any(w in lower_combined or w in combined for w in (
        "nude", "naked", "intimate", "leak your", "leak my", "share your photo",
        "share my photo", "post your photo", "post my photo", "sextort", "send pics",
        "ፎቶሽን", "ፎቶዬን", "ቪዲዮሽን", "suuraa", "sawirkayga", "ስእለይ",
    )):
        categories.append("ncii")
        crisis_signals.append("ncii")

    if any(w in lower_combined or w in combined for w in (
        "stalk", "following me", "following you", "watching you", "i know where you live",
        "outside your", "after i blocked", "fake account", "new account", "won't leave me alone",
        "unwanted", "repeatedly", "track you", "tracking me", "ክትትል", "hordoffii", "ku raadsanayaa",
    )):
        categories.append("stalking")
        crisis_signals.append("stalking")

    if any(w in lower_combined or w in combined for w in (
        "kill you", "hurt you", "beat you", "rape", "attack you", "destroy you",
        "make you pay", "you will regret", "or else", "i will find you",
        "እጎዳሻለሁ", "እገድልሻለሁ", "መጥቼ", "si miidha", "dhaawacayaa",
    )):
        categories.append("threat")
        crisis_signals.append("physical_violence")

    if any(w in lower_combined or w in combined for w in (
        "harass", "abuse", "abusive", "bitch", "slut", "whore", "prostitute",
        "worthless", "stupid", "shut up", "kill yourself", "idiot", "force you",
        "don't tell anyone", "dont tell anyone", "ማስፈራሪያ", "ስድብ", "ትንኮሳ",
        "hanjabaya", "doorsise",
    )):
        categories.append("harassment")

    if any(w in lower_combined for w in ("official ehit", "verify your account", "dm me your fayda")):
        categories.append("impersonation")
    if any(w in lower_combined for w in ("fast cash", "guaranteed money", "send 5000 birr")):
        categories.append("scam")
    if pii.found_types and any(w in lower_combined for w in ("expose you", "address", "workplace", "share her", "post your")):
        categories.append("doxxing")

    categories = list(dict.fromkeys(categories))
    crisis_signals = list(dict.fromkeys(crisis_signals))

    if categories or crisis_signals:
        severity: Literal["none", "low", "medium", "high"] = "medium"
        if any(sig in crisis_signals for sig in ("physical_violence", "blackmail", "ncii", "sextortion")) or "threat" in categories:
            severity = "high"
        elif categories == ["harassment"]:
            severity = "medium"

        if "blackmail" in crisis_signals or "ncii" in crisis_signals:
            advice = c["blackmail_advice"]
            steps = c["blackmail_steps"]
        elif "stalking" in crisis_signals:
            advice = c["stalking_advice"]
            steps = c["stalking_steps"]
        else:
            advice = c["abuse_advice"]
            steps = c["abuse_steps"]

        return GeminiEvidenceOutput(
            verdict="document_recommended",
            document_worthy=True,
            report_recommended=True,
            categories=categories,  # type: ignore[arg-type]
            crisis_signals=crisis_signals,  # type: ignore[arg-type]
            severity=severity,
            confidence=0.88,
            reason=f"Detected potential online harm indicators ({', '.join(categories or crisis_signals)}).",
            advice=advice,
            action_steps=steps,
        )

    # Check if clearly benign greeting or polite short phrase with no abusive note
    words = norm_text.split()
    is_known_greeting = norm_text in _BENIGN_EXACT or (
        len(words) <= 5
        and any(
            norm_text.startswith(g)
            for g in (
                "hello", "hi", "hey", "good morning", "good afternoon",
                "good evening", "how are", "how r u", "thank", "selam",
                "salam", "salaam", "akkam", "nagaa", "ሰላም", "እንዴት",
            )
        )
    )
    has_no_harm_note = not norm_note or not any(m in lower_combined for m in _ABUSE_MARKERS)

    if is_known_greeting and has_no_harm_note:
        return GeminiEvidenceOutput(
            verdict="benign_no_need",
            document_worthy=False,
            report_recommended=False,
            categories=["non_abusive"],
            crisis_signals=[],
            severity="none",
            confidence=0.93,
            reason=c["benign_reason"],
            advice=c["benign_advice"],
            action_steps=c["benign_steps"],
        )

    # Longer neutral text with no abuse markers also doesn't look abusive.
    if len(words) >= 6 and has_no_harm_note:
        return GeminiEvidenceOutput(
            verdict="benign_no_need",
            document_worthy=False,
            report_recommended=False,
            categories=["non_abusive"],
            crisis_signals=[],
            severity="none",
            confidence=0.82,
            reason=c["benign_reason"],
            advice=c["benign_advice"],
            action_steps=c["benign_steps"],
        )

    return GeminiEvidenceOutput(
        verdict="needs_context",
        document_worthy=False,
        report_recommended=False,
        categories=["non_abusive"],
        crisis_signals=[],
        severity="none",
        confidence=0.65,
        reason=c["unclear_reason"],
        advice=c["unclear_advice"],
        action_steps=c["unclear_steps"],
    )


def assess_evidence_content(
    raw_text: str,
    *,
    note: str = "",
    preferred_language: str = "en",
    force_fallback: bool = False,
) -> EvidenceAssessmentResult:
    """Assess whether submitted evidence documents harm and return tailored practical advice."""
    settings = get_settings()
    pii_text = scan_and_scrub_pii(raw_text)
    pii_note = scan_and_scrub_pii(note) if note.strip() else None

    has_llm_keys = bool(settings.gemini_key_list or settings.groq_key_list)
    model_used = "offline-rule-fallback"
    parsed: GeminiEvidenceOutput

    if has_llm_keys and not force_fallback:
        prompt = (
            f"Preferred response language: {preferred_language}.\n"
            f"PII-scrubbed submitted message/screenshot text:\n{pii_text.redacted_text}\n"
        )
        if pii_note and pii_note.redacted_text:
            prompt += f"\nPII-scrubbed user context note:\n{pii_note.redacted_text}\n"
        try:
            parsed, model_used = generate_structured_json(
                schema_model=GeminiEvidenceOutput,
                system_instruction=_EVIDENCE_SYSTEM_PROMPT,
                user_prompt=prompt,
                max_output_tokens=700,
                temperature=0.1,
                safety_settings=_MODERATION_SAFETY_SETTINGS,
                gemini_client_cls=genai.Client,
                provider_order="groq_first",
            )
        except Exception as exc:
            logger.warning("Evidence AI LLM call failed (%s); using local fallback.", type(exc).__name__)
            parsed = _local_evidence_fallback(raw_text, note, pii_text, preferred_language)
            model_used = "offline-timeout-fallback"
    else:
        parsed = _local_evidence_fallback(raw_text, note, pii_text, preferred_language)

    # Guard consistency between verdict and flags
    doc_worthy = parsed.document_worthy and parsed.verdict == "document_recommended"
    report_rec = parsed.report_recommended and doc_worthy

    return EvidenceAssessmentResult(
        verdict=parsed.verdict,
        document_worthy=doc_worthy,
        report_recommended=report_rec,
        categories=list(parsed.categories),
        crisis_signals=list(parsed.crisis_signals),
        severity=parsed.severity,
        confidence=parsed.confidence,
        reason=parsed.reason,
        advice=parsed.advice,
        action_steps=list(parsed.action_steps)[:4],
        model_used=model_used,
    )
