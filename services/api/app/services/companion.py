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
from app.services.llm_client import generate_structured_json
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
            "I hear how much pain you are carrying right now, and you do not have to face this alone. "
            "Your life and safety matter. Please reach out right now to someone you trust or call a confidential "
            "support line—human counselors and emergency responders are ready to help you through this moment."
        ),
        "steps": [
            "Call EliDA (9043) for confidential emotional support or MSI Ethiopia (8844) for care guidance.",
            "If you are in immediate physical danger or feel unable to stay safe, call 991 right away.",
            "Move to a safer place or stay near a trusted friend, family member, or neighbor while you reach out.",
        ],
    },
    "am": {
        "reply": (
            "አሁን ያለብሽ ከባድ ጭንቀት እና ህመም ይሰማኛል፤ ብቻሽን አይደለሽም። ህይወትሽ እና ደህንነትሽ በጣም ዋጋ አላቸው። "
            "እባክሽ አሁንኑ የምታምኚውን ሰው አነጋግሪ ወይም ከታች ካሉት ሚስጥራዊ የድጋፍ መስመሮች አንዱን ደውይ።"
        ),
        "steps": [
            "ሚስጥራዊ የስነ-ልቦና ድጋፍ ለማግኘት EliDA (9043) ወይም MSI (8844) አሁንኑ ይደውሉ።",
            "ቀጥተኛ የአካል አደጋ ካለ ወይም ደህንነትዎ አስጊ ከሆነ ወዲያውኑ 991 ይደውሉ።",
            "የሚያምኑትን ጓደኛ፣ ቤተሰብ ወይም ጎረቤት አጠገብዎ እንዲቆዩ ያድርጉ።",
        ],
    },
    "om": {
        "reply": (
            "Dhiphinaa fi dhukkuba amma sitti dhaga'amaa jiru nan hubadha; kophaa kee miti. Lubbuun kee fi nageenyi kee baay'ee barbaachisaadha. "
            "Maaloo amma nama amantu quunnami ykn sarara gargaarsaa iccitii armaan gadiitti bilbili."
        ),
        "steps": [
            "Deeggarsa xinsammuu iccitiif EliDA (9043) ykn MSI (8844) amma bilbili.",
            "Yoo balaan ariifachiisaan jiraate ykn of eeguu dadhabde yeruma sana 991 bilbili.",
            "Nama amantu bira turii gargaarsa kadhadhu.",
        ],
    },
    "ti": {
        "reply": (
            "ሕጂ ዘለኪ ከቢድ ቃንዛን ጭንቀትን ይርድኣኒ እዩ፤ በይንኺ ኣይኮንክን። ህይወትክን ድሕንነትክን ኣዝዩ ክቡር እዩ። "
            "በጃኺ ሕጂ እትኣምንዮ ሰብ ኣዘራርቢ ወይ ናብ ታሕቲ ዘለዉ ምስጢራዊ መስመራት ሓገዝ ደውሊ።"
        ),
        "steps": [
            "ንምስጢራዊ ስነ-ልቦናዊ ደገፍ ናብ EliDA (9043) ወይ MSI (8844) ሕጂ ደውሊ።",
            "ህጹጽ ሓደጋ እንተሃልዩ ብቕጽበት 991 ደውሊ።",
            "ምስ እትኣምንዮ ዓርኪ ወይ ቤተሰብ ሓቢርኪ ጽንሒ።",
        ],
    },
    "so": {
        "reply": (
            "Waan dareemayaa xanuunka iyo culayska ku haysta hadda; keligaa ma tihid. Noloshanada iyo badbaadadaadu waa muhiim. "
            "Fadlan hadda la xiriir qof aad ku kalsoon tahay ama wac khadadka caawimaadda qarsoodiga ah ee hoose."
        ),
        "steps": [
            "Wac EliDA (9043) si aad u hesho taageero nafsi ah oo qarsoodi ah ama MSI (8844).",
            "Haddii aad ku jirto khatar degdeg ah, isla markiiba wac 991.",
            "La joog qof aad ku kalsoon tahay intaad caawimo helayso.",
        ],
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
    lang = language if language in ("am", "om", "ti", "so", "en") else "en"
    all_refs = db.scalars(select(ReferralService)).all()
    ref_map = {r.id: r for r in all_refs}

    if _is_acute_distress(message):
        crisis_ref_ids = [
            rid
            for rid in ("ref-elida-9043", "ref-police-991", "ref-msi-8844", "ref-ewla-7711", "ref-antitrafficking-8797")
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
            sys_prompt = (
                "You are Ehit ('sister'), a warm, caring, non-judgmental friend and private safe-space companion "
                f"for Ethiopian women and girls. Respond naturally and empathetically in language code '{lang}'.\n"
                "CONVERSATION & DO-NO-HARM RULES (SD-9, FR-5.2, FR-5.3):\n"
                "1. Talk like a supportive, trustworthy friend: listen without judging, blaming, or lecturing. "
                "If she greets you or vents, respond warmly and invite her to share at her own pace—do NOT dump policy rules or bullet walls.\n"
                "2. Never encourage self-harm, violence, or retaliation. Always protect her safety and dignity.\n"
                "3. When she describes abuse, blackmail, stalking, leaked images, or fear, weave in practical safe steps from the Vetted Guidance and offer relevant verified Ethiopian hotlines gently.\n"
                "4. Ground any specific Ethiopian legal/safety facts and phone numbers strictly in the Vetted Guidance and Referral Directory below; do NOT invent laws, numbers, shelters, or organizations.\n"
                "5. NEVER ask for her real name, phone number, address, Fayda ID, or third-party identifying info.\n"
                "6. Keep safe_steps empty ([]) for simple greetings/casual check-ins, and populate 2-4 concise steps only when she asks for help or shares a problem."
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
                max_output_tokens=700,
                temperature=0.45,
                gemini_client_cls=genai.Client,
                provider_order="gemini_first",
            )
            return CompanionResult(
                reply=parsed.reply,
                safe_steps=parsed.safe_steps,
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
                referrals=referrals if (matched_topic or parsed.safe_steps) else [],
                limitations_notice=_LIMITATIONS.get(lang, _LIMITATIONS["en"]),
                model_used=model_used,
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
    )

