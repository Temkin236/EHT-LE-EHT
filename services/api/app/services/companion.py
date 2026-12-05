"""Grounded AI Companion service over vetted guidance and referrals (FR-5.1–5.4, SD-9)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import List

from google import genai
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import ReferralService, VettedGuidanceDoc
from app.services.pii import scan_and_scrub_pii


class CompanionStructuredReply(BaseModel):
    reply: str = Field(description="Calm, survivor-centred response strictly grounded in the vetted guidance.")
    safe_steps: List[str] = Field(default_factory=list)
    cited_guidance_ids: List[str] = Field(default_factory=list)
    recommend_human_helper: bool = True


@dataclass
class CompanionResult:
    reply: str
    safe_steps: List[str]
    cited_guidance: List[dict]
    referrals: List[dict]
    limitations_notice: str
    model_used: str


_LIMITATIONS = {
    "en": "Informational guidance only from partner-reviewed materials. It does not replace legal counsel, counseling, medical care, or emergency services.",
    "am": "ይህ መረጃ ከተረጋገጡ መመሪያዎች የተወሰደ ለግንዛቤ ብቻ ነው፤ የህግ፣ የህክምና ወይም የአስቸኳይ ጊዜ እርዳታን አይተካም።",
    "om": "Kun odeeffannoo qajeelfama mirkanaa'e irraa qofa; bakka gorsa seeraa, yaalaa ykn tajaajila hatattamaa hin bu'u.",
    "ti": "እዚ ሓበሬታ ካብ ዝተረጋገጸ መምርሒ ዝተወስደ ንግንዛቤ ጥራይ እዩ፤ ናይ ሕጊ፣ ሕክምና ወይ ህጹጽ ሓገዝ ኣይትክእን።",
    "so": "Tani waa macluumaad ku salaysan hage la hubiyay oo keliya; ma beddelayso talo sharci, caafimaad, ama adeeg degdeg ah.",
}


def _select_relevant_guidance(db: Session, query: str) -> List[VettedGuidanceDoc]:
    docs = db.scalars(select(VettedGuidanceDoc)).all()
    q = query.lower()
    scored: List[tuple[int, VettedGuidanceDoc]] = []
    topic_keywords = {
        "blackmail": ("blackmail", "extort", "money", "birr", "ብላክሜይል", "ገንዘብ", "ማስፈራሪያ", "maallaqa", "doorsis", "lacag", "hanjabaya"),
        "stalking": ("stalk", "follow", "track", "telegram", "password", "ክትትል", "hordoffii", "daba-gal"),
        "ncii": ("photo", "video", "image", "nude", "ፎቶ", "ምስል", "suuraa", "viidiyoo", "ስእለይ", "sawir"),
        "rights_and_privacy": ("law", "police", "right", "privacy", "legal", "ህግ", "ፖሊስ", "መብት", "seera", "poolisii"),
    }
    for doc in docs:
        score = 0
        for kw in topic_keywords.get(doc.topic, ()):
            if kw in q or kw in query:
                score += 2
        if doc.topic == "rights_and_privacy":
            score += 1  # Always include baseline privacy & limits context
        scored.append((score, doc))
    scored.sort(key=lambda item: item[0], reverse=True)
    return [doc for _, doc in scored[:3]]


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
) -> CompanionResult:
    """Answer member questions strictly from vetted guidance without retaining PII (FR-5.1–5.4, SD-9)."""
    settings = get_settings()
    pii = scan_and_scrub_pii(message)
    docs = _select_relevant_guidance(db, message)
    all_refs = db.scalars(select(ReferralService)).all()
    ref_map = {r.id: r for r in all_refs}

    cited_ids: List[str] = [d.id for d in docs]
    relevant_ref_ids: List[str] = []
    for d in docs:
        for rid in d.referral_ids:
            if rid not in relevant_ref_ids and rid in ref_map:
                relevant_ref_ids.append(rid)
    referrals = [_format_referral(ref_map[rid], language) for rid in relevant_ref_ids]

    context_blocks = []
    for d in docs:
        title = d.titles.get(language) or d.titles.get("en", "")
        points = d.body.get(language) or d.body.get("en", [])
        context_blocks.append(f"[{d.id}] (v{d.version}, verified {d.last_verified_at}) {title}:\n- " + "\n- ".join(points))
    context_text = "\n\n".join(context_blocks)
    ref_text = "\n".join(f"- {r['name']}: {r['phone']} ({r['description']})" for r in referrals)

    if settings.gemini_api_key.strip():
        try:
            client = genai.Client(api_key=settings.gemini_api_key)
            sys_prompt = (
                "You are the Ehit Le Ehit private AI Companion. Respond calmly, supportively, and clearly "
                f"in language code '{language}'.\n"
                "STRICT GROUNDING RULES (SD-9, FR-5.2, FR-5.3):\n"
                "1. Answer ONLY using facts from the Vetted Guidance and Referral Directory provided.\n"
                "2. Do NOT invent Ethiopian laws, phone numbers, shelters, or organizations.\n"
                "3. NEVER ask the user for her real name, phone number, address, Fayda ID, or third-party identifying info.\n"
                "4. Clearly state that this is informational guidance only and recommend human helpers/hotlines for legal, medical, or emergency decisions."
            )
            interaction = client.interactions.create(
                model=settings.moderation_model_name,
                system_instruction=sys_prompt,
                input=(
                    f"Vetted Guidance:\n{context_text}\n\n"
                    f"Verified Referrals:\n{ref_text}\n\n"
                    f"Member question (PII-stripped):\n{pii.redacted_text}"
                ),
                store=False,  # FR-5.3 / SD-3: Zero server-side storage
                generation_config={"thinking_level": "low", "max_output_tokens": 700},
                response_format={
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": CompanionStructuredReply.model_json_schema(),
                },
                timeout=4.0,
            )
            if interaction.output_text:
                parsed = CompanionStructuredReply.model_validate_json(interaction.output_text)
                return CompanionResult(
                    reply=parsed.reply,
                    safe_steps=parsed.safe_steps,
                    cited_guidance=[
                        {
                            "id": d.id,
                            "title": d.titles.get(language) or d.titles.get("en", ""),
                            "version": d.version,
                            "last_verified_at": d.last_verified_at,
                        }
                        for d in docs
                        if d.id in (parsed.cited_guidance_ids or cited_ids)
                    ],
                    referrals=referrals,
                    limitations_notice=_LIMITATIONS.get(language, _LIMITATIONS["en"]),
                    model_used=settings.moderation_model_name,
                )
        except Exception:
            pass

    # Deterministic grounded fallback directly from vetted docs
    primary = docs[0] if docs else None
    steps = (primary.body.get(language) or primary.body.get("en", [])) if primary else []
    intro = (
        primary.titles.get(language) or primary.titles.get("en", "")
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
                "title": d.titles.get(language) or d.titles.get("en", ""),
                "version": d.version,
                "last_verified_at": d.last_verified_at,
            }
            for d in docs
        ],
        referrals=referrals,
        limitations_notice=_LIMITATIONS.get(language, _LIMITATIONS["en"]),
        model_used="vetted-grounded-fallback",
    )

