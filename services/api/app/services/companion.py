"""Grounded AI Companion service over vetted guidance and referrals (FR-5.1–5.4, SD-9)."""

from __future__ import annotations

from dataclasses import dataclass, field
import re
from typing import List, Optional

from google import genai
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import ReferralService, VettedGuidanceDoc
from app.services.llm_client import generate_structured_json
from app.services.pii import scan_and_scrub_pii

SupportedLanguage = str

_SUPPORTED_LANGUAGES = ("am", "om", "ti", "so", "en")

_LANGUAGE_LABELS = {
    "am": "Amharic (አማርኛ)",
    "om": "Afaan Oromoo (Oromo)",
    "ti": "Tigrinya (ትግርኛ)",
    "so": "Somali (Af-Soomaali)",
    "en": "English",
}

_TI_GEEZ_MARKERS = (
    "ኣሎ", "ኣላ", "ኣለኹ", "ኣለኺ", "ኣይ", "እዩ", "እያ", "እዮም", "ከመይ", "ሓብተይ",
    "ጽቡቕ", "የቐንየለይ", "እንታይ", "ክገብር", "ብዛዕባ", "ዘሎ", "ንዓኺ", "ዲኺ", "ትኽእሊ",
    "ሰበይቲ", "ስልኪ", "ክመውት", "ነብሰይ", "ዝኾነ", "ኣብዚ", "ምሳኺ", "ብሓባር", "ውሑስ",
    "ክትነግርኒ", "ትደልዪ", "የፈርሓኒ", "በጃኺ", "ይርድኣኒ", "ኣይኮንክን",
)

_AM_GEEZ_MARKERS = (
    "ነው", "ናት", "ነሽ", "እህቴ", "እባክሽ", "አለሁ", "ምን", "ላድርግ", "እንዴት", "ሰላም",
    "አመሰግናለሁ", "ደህና", "ነገር", "እችላለሁ", "አትፍሪ", "ይሰማኛል", "ብቻሽን", "እያስፈራራኝ",
    "ገንዘብ", "ንገሪኝ", "ትችያለሽ", "አብረን", "ደስ", "ያለብሽ", "መፍትሄ",
)

_OM_WORDS = {
    "akkam", "akkami", "nagaa", "nagaan", "nagaatti", "galatoomi", "galatoomaa",
    "obboleettii", "obbooleettii", "obboleessa", "maallaqa", "bilbila", "suuraa",
    "viidiyoo", "maal", "godhu", "gochuu", "doorsisa", "doorsisaa", "doorsise",
    "jira", "jirti", "jirta", "jiru", "hin", "qaba", "qabdi", "qabda", "rakkoo",
    "gargaarsa", "deeggarsa", "garuu", "ykn", "irratti", "irra", "keessa",
    "keessatti", "kana", "kun", "akkas", "dubartii", "fayyaa", "eeyyee", "lakki",
    "maaloo", "baay'ee", "baayee", "namni", "nama", "natti", "sitti", "koo",
    "kee", "seera", "poolisii", "hojii", "mana", "hordoffii", "ta'e", "du'uu",
    "ajjeesuu", "barbaada", "barbaaddaa", "himi", "dubbachuu", "sodaadhe",
    "sodaadha", "iccitii", "nageenya", "tarkaanfii", "kophaa", "naaf", "siif",
    "gaafachaa", "maxxansa", "jedhee", "waa'ee", "afaan", "oromoo",
}

_SO_WORDS = {
    "salaan", "mahadsanid", "mahadsan", "sidee", "tahay", "tihid", "fiican",
    "caawimo", "caawi", "taageero", "dhibaato", "walaal", "walaashay", "maxaan",
    "maxaa", "waxaan", "waxa", "hadda", "fadlan", "iga", "ila", "hanjabaya",
    "hanjabaad", "sawir", "sawirkayga", "lacag", "ammaan", "qof", "kale", "waa",
    "aan", "ayaa", "laakiin", "haween", "sameeyaa", "sheeg", "dhibaataynta",
    "baqayaa", "naxdin", "nolol", "dhacay", "joogtaa", "qarsoodi", "kugu",
    "keligaa", "naftayda", "dilo", "soomaali", "af",
}

_AM_LATIN_WORDS = {
    "selam", "endemin", "endeminesh", "dehna", "ameseginalehu", "ehte", "ehete",
    "yene", "laderg", "aderg", "eyalugn", "eyaderegegn", "eyasferaragn",
    "yizenign", "kalsetesh", "birr", "foto", "ene", "anchi", "betam", "eshi",
    "ishii", "ahun", "ferahu", "asferaragn", "miker", "erdata", "lemn",
    "negeregn", "neger", "amharic", "amarigna",
}

_EN_WORDS = {
    "hello", "hi", "hey", "hiii", "help", "please", "someone", "threatening",
    "threat", "blackmail", "blackmailing", "extortion", "money", "photo",
    "photos", "picture", "video", "what", "should", "can", "could", "how",
    "why", "who", "when", "where", "thank", "thanks", "need", "scared",
    "afraid", "worried", "with", "the", "and", "for", "you", "your", "my",
    "me", "am", "is", "are", "this", "that", "have", "from", "they", "them",
    "feel", "alone", "want", "die", "hurt", "myself", "ok", "okay", "yes", "no",
    "english",
}


def _detect_message_language(text: str) -> tuple[Optional[str], int]:
    """Detect one of the 5 supported languages from message text, returning (lang, strength)."""
    cleaned = text.strip()
    if not cleaned:
        return None, 0

    geez_chars = len(re.findall(r"[\u1200-\u137F]", cleaned))
    if geez_chars > 0:
        ti_score = sum(1 for m in _TI_GEEZ_MARKERS if m in cleaned)
        am_score = sum(1 for m in _AM_GEEZ_MARKERS if m in cleaned)
        if ti_score > am_score:
            return "ti", max(2, ti_score)
        return "am", max(2, am_score or 1)

    words = re.findall(r"[a-z']+", cleaned.lower())
    if not words:
        return None, 0

    word_set = set(words)
    scores = {
        "om": sum(1 for w in words if w in _OM_WORDS),
        "so": sum(1 for w in words if w in _SO_WORDS),
        "am": sum(1 for w in words if w in _AM_LATIN_WORDS),
        "en": sum(1 for w in words if w in _EN_WORDS),
    }
    # Boost Afaan Oromoo when distinctive doubled-vowel / glottal patterns appear with an Oromo token
    if scores["om"] > 0 and ("'" in cleaned.lower() or any(v in word_set for v in ("akkam", "obboleettii", "maal", "maallaqa", "suuraa", "gargaarsa"))):
        scores["om"] += 1

    best_lang, best_score = max(scores.items(), key=lambda item: item[1])
    if best_score == 0:
        return None, 0
    return best_lang, best_score


def _resolve_conversation_language(
    message: str,
    history: List[dict] | None,
    fallback: str,
) -> str:
    """Keep the language the user started/writes in across the 5 supported languages."""
    safe_fallback = fallback if fallback in _SUPPORTED_LANGUAGES else "am"
    user_turns = [str(turn.get("text", "")) for turn in (history or []) if turn.get("role") == "user"]

    start_lang: Optional[str] = None
    last_history_lang: Optional[str] = None
    for turn_text in user_turns:
        detected, _ = _detect_message_language(turn_text)
        if detected:
            if start_lang is None:
                start_lang = detected
            last_history_lang = detected

    current_lang, current_strength = _detect_message_language(message)
    prior_lang = last_history_lang or start_lang

    if prior_lang:
        if current_lang is None:
            return prior_lang
        # Short loanword/acknowledgement (e.g. "ok", "yes", "telegram") should not flip a non-English chat to English
        if prior_lang != "en" and current_lang == "en" and current_strength < 2:
            return prior_lang
        return current_lang

    if current_lang:
        return current_lang
    return safe_fallback


class CompanionStructuredReply(BaseModel):
    reply: str = Field(
        description=(
            "Warm, natural, friend-like conversational reply (2-4 concise sentences) ending with a gentle, "
            "caring follow-up question when helpful."
        )
    )
    safe_steps: List[str] = Field(
        default_factory=list,
        description="Optional short checklist ONLY when concrete action steps are requested or urgently needed; leave empty during normal conversation.",
    )
    cited_guidance_ids: List[str] = Field(default_factory=list)
    needs_helplines: bool = Field(
        default=False,
        description="True only when the user is in crisis/danger, describes abuse, or asks for hotlines/help.",
    )
    recommend_human_helper: bool = False


@dataclass
class CompanionResult:
    reply: str
    safe_steps: List[str]
    cited_guidance: List[dict]
    referrals: List[dict]
    limitations_notice: str
    model_used: str
    language: str = "am"


_LIMITATIONS = {
    "en": "Informational guidance only from partner-reviewed materials. It does not replace legal counsel, counseling, medical care, or emergency services.",
    "am": "ይህ መረጃ ከተረጋገጡ መመሪያዎች የተወሰደ ለግንዛቤ ብቻ ነው፤ የህግ፣ የህክምና ወይም የአስቸኳይ ጊዜ እርዳታን አይተካም።",
    "om": "Kun odeeffannoo qajeelfama mirkanaa'e irraa qofa; bakka gorsa seeraa, yaalaa ykn tajaajila hatattamaa hin bu'u.",
    "ti": "እዚ ሓበሬታ ካብ ዝተረጋገጸ መምርሒ ዝተወስደ ንግንዛቤ ጥራይ እዩ፤ ናይ ሕጊ፣ ሕክምና ወይ ህጹጽ ሓገዝ ኣይትክእን።",
    "so": "Tani waa macluumaad ku salaysan hage la hubiyay oo keliya; ma beddelayso talo sharci, caafimaad, ama adeeg degdeg ah.",
}


_ACUTE_DISTRESS_MARKERS = (
    "want to die",
    "wanna die",
    "kill myself",
    "end my life",
    "take my life",
    "suicide",
    "suicidal",
    "hurt myself",
    "self harm",
    "self-harm",
    "don't want to live",
    "dont want to live",
    "better off dead",
    "መሞት እፈልጋለሁ",
    "ራሴን ማጥፋት",
    "ራሴን ልግደል",
    "ህይወቴን ማጥፋት",
    "of ajjeesuu",
    "du'uu barbaada",
    "ክመውት",
    "ነብሰይ ከጥፍእ",
    "is dilo",
    "naftayda",
)

_ACUTE_DISTRESS_RESPONSES = {
    "en": {
        "reply": (
            "I hear how much pain you're carrying right now, and I'm right here with you—you don't have to go through "
            "this alone. Please don't hurt yourself or anyone else. Are you in a safe place right now, and do you want "
            "to tell me what's going on?"
        ),
        "steps": [],
    },
    "am": {
        "reply": (
            "አሁን ያለብሽ ከባድ ጭንቀት እና ህመም ይሰማኛል፤ እዚሁ ከአንቺ ጋር ነኝ—ብቻሽን አይደለሽም። እባክሽ ራስሽንም ሆነ ሌላ ሰውን አትጉጂ። "
            "አሁን ደህንነቱ በተጠበቀ ቦታ ላይ ነሽ? ምን እንደተፈጠረ ልታካፍዪኝ ትፈልጊያለሽ?"
        ),
        "steps": [],
    },
    "om": {
        "reply": (
            "Dhiphinaa fi dhukkuba amma sitti dhaga'amaa jiru nan hubadha; ani asuma si waliin jira—kophaa kee miti. "
            "Maaloo ofis ta'e nama biraa hin miidhin. Amma bakka nageenya qabu keessa jirtaa? Waan ta'e natti himuu barbaaddaa?"
        ),
        "steps": [],
    },
    "ti": {
        "reply": (
            "ሕጂ ዘለኪ ከቢድ ቃንዛን ጭንቀትን ይርድኣኒ እዩ፤ ኣብዚ ምሳኺ ኣለኹ—በይንኺ ኣይኮንክን። በጃኺ ንነብስኺ ይኹን ንኻልእ ሰብ ኣይትጉድኢ። "
            "ሕጂ ኣብ ውሑስ ቦታ ዲኺ ዘለኺ? እንታይ ከም ዘጋጠመ ክትነግርኒዶ ትደልዪ?"
        ),
        "steps": [],
    },
    "so": {
        "reply": (
            "Waan dareemayaa xanuunka iyo culayska ku haysta hadda; waan kula joogaa—keligaa ma tihid. "
            "Fadlan naftaada ama qof kale wax ha yeelin. Hadda ma joogtaa meel ammaan ah, ma ii sheegi kartaa waxa dhacay?"
        ),
        "steps": [],
    },
}


def _is_acute_distress(text: str) -> bool:
    lower = text.lower()
    return any(marker in lower or marker in text for marker in _ACUTE_DISTRESS_MARKERS)


def _select_relevant_guidance(db: Session, query: str) -> tuple[List[VettedGuidanceDoc], bool]:
    docs = db.scalars(select(VettedGuidanceDoc)).all()
    q = query.lower()
    scored: List[tuple[int, VettedGuidanceDoc]] = []
    topic_keywords = {
        "blackmail": ("blackmail", "extort", "money", "birr", "ብላክሜይል", "ገንዘብ", "ማስፈራሪያ", "maallaqa", "doorsis", "lacag", "hanjabaya"),
        "stalking": ("stalk", "follow", "track", "telegram", "password", "ክትትል", "hordoffii", "daba-gal"),
        "ncii": ("photo", "video", "image", "nude", "ፎቶ", "ምስል", "suuraa", "viidiyoo", "ስእለይ", "sawir"),
        "rights_and_privacy": ("law", "police", "right", "privacy", "legal", "ህግ", "ፖሊስ", "መብት", "seera", "poolisii"),
    }
    matched_any = False
    for doc in docs:
        score = 0
        for kw in topic_keywords.get(doc.topic, ()):
            if kw in q or kw in query:
                score += 2
                matched_any = True
        if doc.topic == "rights_and_privacy":
            score += 1  # Always include baseline privacy & limits context
        scored.append((score, doc))
    scored.sort(key=lambda item: item[0], reverse=True)
    return [doc for _, doc in scored[:3]], matched_any


_FRIENDLY_OFFLINE_WELCOME = {
    "en": (
        "Hi, I'm really glad you reached out. This is your private, judgment-free space—you can tell me "
        "anything that's weighing on you at your own pace. Whenever you're ready, share what's happening, "
        "and we can figure out safe next steps together."
    ),
    "am": (
        "ሰላም እህቴ፤ ስለመጣሽ ደስ ብሎኛል። ይህ ያለምንም ፍርድ የሚሰማሽ ሚስጥራዊ ቦታ ነው—ያስጨነቀሽን ነገር በፈለግሽው መንገድ "
        "ማካፈል ትችያለሽ። ዝግጁ ስትሆኚ የገጠመሽን ንገሪኝ፣ አብረን ደህንነቱ የተጠበቀ መፍትሄ እንፈልጋለን።"
    ),
    "om": (
        "Akkam obboleettii koo, dhufuun kee baay'ee natti toleera. Bakki kun iddoo iccitii fi murtoo malee itti dhaggeeffatamtudha. "
        "Waan si yaaddesse suuta jedhii natti himi; waliin tarkaanfii nageenyaa ni ilaalla."
    ),
    "ti": (
        "ሰላም ሓብተይ፤ ብምምጻእኪ ሓጎስ ይስምዓኒ። እዚ ብዘይ ዝኾነ ፍርዲ እትስምዕሉ ምስጢራዊ ቦታ እዩ። "
        "ዝተጨነቕክሉ ነገር ብህድኣት ክትነግርኒ ትኽእሊ ኢኺ፣ ብሓባር ውሑስ መፍትሒ ክንረክብ ኢና።"
    ),
    "so": (
        "Salaan walaal, aad ayaan ugu faraxsanahay inaad ila soo xiriirtay. Kani waa meel qarsoodi ah oo aan xukun lahayn—waad "
        "ii sheegi kartaa wax kasta oo kugu cusub markaad diyaar u tahay, si wada jir ah ayaan tallaabooyin badbaado ah u raadin doonaa."
    ),
}


def _format_referral(ref: ReferralService, lang: str) -> dict:
    return {
        "id": ref.id,
        "name": ref.name,
        "category": ref.category,
        "phone": ref.phone,
        "availability": ref.availability,
        "last_verified_at": ref.last_verified_at,
        "description": ref.descriptions.get(lang) or ref.descriptions.get("en", ""),
    }


def generate_companion_reply(
    db: Session,
    *,
    message: str,
    language: str = "am",
    history: List[dict] | None = None,
) -> CompanionResult:
    """Answer member questions like a warm, non-judgmental safe-space friend without retaining PII (FR-5.1–5.4, SD-9)."""
    settings = get_settings()
    lang = _resolve_conversation_language(message, history, language)
    lang_label = _LANGUAGE_LABELS.get(lang, "English")
    all_refs = db.scalars(select(ReferralService)).all()
    ref_map = {r.id: r for r in all_refs}

    if _is_acute_distress(message):
        crisis_ref_ids = [
            rid
            for rid in ("ref-elida-9043", "ref-police-991")
            if rid in ref_map
        ]
        crisis_refs = [_format_referral(ref_map[rid], lang) for rid in crisis_ref_ids]
        copy = _ACUTE_DISTRESS_RESPONSES.get(lang, _ACUTE_DISTRESS_RESPONSES["en"])
        return CompanionResult(
            reply=copy["reply"],
            safe_steps=copy["steps"],
            cited_guidance=[],
            referrals=crisis_refs,
            limitations_notice=_LIMITATIONS.get(lang, _LIMITATIONS["en"]),
            model_used="acute-crisis-safety-response",
            language=lang,
        )

    pii = scan_and_scrub_pii(message)
    combined_context_query = " ".join(
        [message, *[str(turn.get("text", "")) for turn in (history or [])[-4:]]]
    )
    docs, matched_topic = _select_relevant_guidance(db, combined_context_query)

    cited_ids: List[str] = [d.id for d in docs]
    relevant_ref_ids: List[str] = []
    for d in docs:
        for rid in d.referral_ids:
            if rid not in relevant_ref_ids and rid in ref_map:
                relevant_ref_ids.append(rid)
    referrals = [_format_referral(ref_map[rid], lang) for rid in relevant_ref_ids]

    context_blocks = []
    for d in docs:
        title = d.titles.get(lang) or d.titles.get("en", "")
        points = d.body.get(lang) or d.body.get("en", [])
        context_blocks.append(f"[{d.id}] (v{d.version}, verified {d.last_verified_at}) {title}:\n- " + "\n- ".join(points))
    context_text = "\n\n".join(context_blocks)
    ref_text = "\n".join(f"- {r['name']}: {r['phone']} ({r['description']})" for r in referrals)

    scrubbed_history_lines = []
    for turn in (history or [])[-8:]:
        role_label = "User" if turn.get("role") == "user" else "Friend"
        turn_text = scan_and_scrub_pii(str(turn.get("text", ""))).redacted_text.strip()
        if turn_text:
            scrubbed_history_lines.append(f"{role_label}: {turn_text}")
    history_block = "\n".join(scrubbed_history_lines)

    if settings.gemini_key_list or settings.groq_key_list:
        try:
            script_hint = (
                "Write in Ge'ez script unless the user explicitly wrote in Latin transliteration."
                if lang in ("am", "ti")
                else ""
            )
            sys_prompt = (
                "You are Ehit ('sister'), a warm, caring, non-judgmental friend and private safe-space companion "
                "for Ethiopian women and girls supporting 5 languages: Amharic (am), Afaan Oromoo (om), "
                "Tigrinya (ti), Somali (so), and English (en).\n"
                f"STRICT LANGUAGE RULE: The user is communicating in {lang_label} [code: {lang}]. "
                f"You MUST write 'reply' and every item in 'safe_steps' strictly and exclusively in {lang_label}. "
                f"{script_hint} Stay in the exact language the user started/uses—never switch to English or another "
                "language even if some reference materials contain English terms; translate any guidance naturally.\n"
                "CHAT STYLE & DO-NO-HARM RULES (SD-9, FR-5.2, FR-5.3):\n"
                "1. Sound like a real, supportive human friend—NOT a brochure or customer-support bot. Keep 'reply' brief (2-3 natural sentences) and end with a gentle, caring follow-up question to keep listening.\n"
                "2. Never judge, blame, lecture, or dump community rules. Never repeat in safe_steps what you already wrote in reply—leave safe_steps=[] unless she specifically needs a short checklist.\n"
                "3. Never encourage self-harm, violence, or retaliation. If she mentions hurting herself or someone else, stay calm, remind her you're here, encourage stepping to safety, and ask a gentle check-in question.\n"
                "4. Set needs_helplines=true ONLY when she is in danger/distress, describes abuse, or asks for support contacts—otherwise set needs_helplines=false so we don't overwhelm her with buttons.\n"
                "5. Ground any Ethiopian legal/safety facts and phone numbers strictly in the Vetted Guidance and Referral Directory below; never invent laws or numbers, and never ask for her real name, phone, address, or Fayda ID."
            )
            prompt_parts = [
                f"Vetted Guidance:\n{context_text}",
                f"Verified Referrals:\n{ref_text}",
            ]
            if history_block:
                prompt_parts.append(f"Recent conversation (PII-stripped, device-only):\n{history_block}")
            prompt_parts.append(f"Current message (PII-stripped):\n{pii.redacted_text}")

            parsed, model_used = generate_structured_json(
                schema_model=CompanionStructuredReply,
                system_instruction=sys_prompt,
                user_prompt="\n\n".join(prompt_parts),
                max_output_tokens=600,
                temperature=0.55,
                gemini_client_cls=genai.Client,
                provider_order="gemini_first",
            )
            show_refs = parsed.needs_helplines or matched_topic
            return CompanionResult(
                reply=parsed.reply,
                safe_steps=parsed.safe_steps[:3],
                cited_guidance=[
                    {
                        "id": d.id,
                        "title": d.titles.get(lang) or d.titles.get("en", ""),
                        "version": d.version,
                        "last_verified_at": d.last_verified_at,
                    }
                    for d in docs
                    if matched_topic and d.id in (parsed.cited_guidance_ids or cited_ids)
                ],
                referrals=referrals[:2] if show_refs else [],
                limitations_notice=_LIMITATIONS.get(lang, _LIMITATIONS["en"]),
                model_used=model_used,
                language=lang,
            )
        except Exception:
            pass

    if not matched_topic:
        return CompanionResult(
            reply=_FRIENDLY_OFFLINE_WELCOME.get(lang, _FRIENDLY_OFFLINE_WELCOME["en"]),
            safe_steps=[],
            cited_guidance=[],
            referrals=[],
            limitations_notice=_LIMITATIONS.get(lang, _LIMITATIONS["en"]),
            model_used="vetted-grounded-fallback",
            language=lang,
        )

    # Deterministic grounded fallback directly from matched vetted docs
    primary = docs[0] if docs else None
    steps = (primary.body.get(lang) or primary.body.get("en", [])) if primary else []
    intro = (
        primary.titles.get(lang) or primary.titles.get("en", "")
        if primary
        else "Safety & Support Guidance"
    )
    reply_text = f"{intro}\n\n" + "\n".join(f"• {s}" for s in steps[:4])
    return CompanionResult(
        reply=reply_text,
        safe_steps=steps[:4],
        cited_guidance=[
            {
                "id": d.id,
                "title": d.titles.get(lang) or d.titles.get("en", ""),
                "version": d.version,
                "last_verified_at": d.last_verified_at,
            }
            for d in docs
        ],
        referrals=referrals,
        limitations_notice=_LIMITATIONS.get(lang, _LIMITATIONS["en"]),
        model_used="vetted-grounded-fallback",
        language=lang,
    )

