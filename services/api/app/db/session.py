"""Database engine, session factory, and initial GREEN / circle seed helpers."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Generator

from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import REPO_ROOT, get_settings
from app.core.security import decrypt_token, hash_identity, hash_secret
from app.db.base import Base
from app.db.models import (
    AnalyticsEvent,
    Circle,
    Member,
    PartnerOrganization,
    ReferralService,
    VettedGuidanceDoc,
    VouchToken,
)

DEFAULT_CIRCLES = [
    {
        "slug": "online-harassment",
        "topic": "online_harassment",
        "titles": {
            "en": "Online Harassment & Cyberbullying",
            "am": "የኦንላይን ትንኮሳ እና ማስፈራራት",
            "om": "Miidhaa fi Doorsisa Toora Interneetii",
            "ti": "ናይ ኦንላይን ምንእኣስን ምፍርራሕን",
            "so": "Dhibaataynta iyo Cagajuglaynta Internetka",
        },
        "descriptions": {
            "en": "Ask for advice and support on unwanted messages, impersonation, or online harassment.",
            "am": "ያልተፈለጉ መልዕክቶች፣ ስም ማጥፋት ወይም የኦንላይን ትንኮሳ ሲያጋጥም ምክር መጠየቂያ።",
            "om": "Ergaa hin barbaachifne fi miidhaa interneetii irratti gorsa wal jijjiiruuf.",
            "ti": "ንዘይድለዩ መልእኽትታትን ናይ ኦንላይን ምንእኣስን ምኽሪ መሕተቲ።",
            "so": "Waydiiso talo ku saabsan farriimaha aan la rabin iyo dhibaataynta online-ka.",
        },
    },
    {
        "slug": "blackmail-sextortion",
        "topic": "blackmail",
        "titles": {
            "en": "Digital Blackmail & Extortion",
            "am": "የዲጂታል ማስፈራሪያ እና ብላክሜይል",
            "om": "Doorsisa Dijitaalaa fi Maallaqa Gaafachuu",
            "ti": "ዲጂታላዊ ምፍርራሕን ገንዘብ ምሕታትን",
            "so": "Hanjaabadda Dhijitaalka iyo Baadda",
        },
        "descriptions": {
            "en": "Anonymous peer support and safe steps if someone threatens to share private content or demands money.",
            "am": "የግል ፎቶ ወይም መረጃ አጋልጣለሁ ብሎ ለሚያስፈራራ ሰው እንዴት ምላሽ መስጠት እንደሚገባ።",
            "om": "Yoo namni suuraa dhuunfaa tamsaasa jedhee doorsise tarkaanfii nageenyaa mari'achuuf.",
            "ti": "ውልቃዊ ምስሊ ከውጽእ እየ ኢሉ ንዘፈራርሕ ሰብ ብኸመይ ከምዝምለስ።",
            "so": "Taageero qarsoodi ah haddii qof kuugu hanjabo inuu faafiyo xog gaar ah.",
        },
    },
    {
        "slug": "relationships",
        "topic": "relationships",
        "titles": {
            "en": "Relationships & Digital Boundaries",
            "am": "ግንኙነቶች እና የዲጂታል ድንበሮች",
            "om": "Hariiroo fi Daangaa Dijitaalaa",
            "ti": "ዝምድናታትን ዲጂታላዊ ዶባትን",
            "so": "Xiriirrada iyo Xuduudaha Dhijitaalka ah",
        },
        "descriptions": {
            "en": "Discuss partner pressure, password sharing, monitoring, and safe boundaries.",
            "am": "ስለ አጋር ክትትል፣ የይለፍ ቃል መጋራት እና ደህንነቱ የተጠበቀ ድንበር መወያያ።",
            "om": "To'annaa bilbilaa, jecha iccitii qooduu fi daangaa nageenyaa irratti mari'achuuf.",
            "ti": "ብዛዕባ ምክትታል መጻምድቲ፣ ፓስዎርድ ምክፋልን ውሑስ ዶብን።",
            "so": "Ka wada hadal cadaadiska lamaanaha, wadaagista erayga sirta ah, iyo xuduudaha badbaadada.",
        },
    },
    {
        "slug": "workplace-campus",
        "topic": "workplace",
        "titles": {
            "en": "Workplace & Campus Safety",
            "am": "የስራ ቦታ እና የግቢ ደህንነት",
            "om": "Nageenya Bakka Hojii fi Yuunivarsiitii",
            "ti": "ድሕንነት ስራሕን ካምፓስን",
            "so": "Badbaadada Goobta Shaqada iyo Jaamacadda",
        },
        "descriptions": {
            "en": "Share experiences and practical strategies around digital or workplace harassment.",
            "am": "በስራ ቦታ ወይም በትምህርት ተቋማት የሚያጋጥሙ ዲጂታል ትንኮሳዎችን መወያያ።",
            "om": "Miidhaa bakka hojii ykn mooraa keessatti mudatu irratti muuxannoo qooduuf.",
            "ti": "ኣብ ስራሕ ወይ ካምፓስ ዘጋጥም ዲጂታላዊ ምንእኣስ ምምይያጥ።",
            "so": "Wadaag khibradaha iyo xeeladaha la xiriira dhibaataynta goobta shaqada.",
        },
    },
    {
        "slug": "legal-questions",
        "topic": "legal_questions",
        "titles": {
            "en": "Ask a Legal Helper",
            "am": "የህግ ረዳትን ይጠይቁ",
            "om": "Gargaaraa Seeraa Gaafadhu",
            "ti": "ናይ ሕጊ ሓጋዚ ሕተቱ",
            "so": "Waydii Caawiye Sharci",
        },
        "descriptions": {
            "en": "Helper-hosted circle for general rights and legal procedure questions (informational only).",
            "am": "በተረጋገጡ የህግ ባለሙያዎች የሚመራ ስለ መብቶች እና አሰራሮች መጠየቂያ ክበብ።",
            "om": "Garee ogeessa seeraa mirkanaa'een gaggeeffamu kan gaaffii mirgaa itti dhiyaatu.",
            "ti": "ብዝተረጋገጹ ናይ ሕጊ ሓገዝቲ ዝምራሕ ናይ መሰል ሕቶታት ክበብ።",
            "so": "Goob ay martigeliyaan kaaliyeyaal sharci si aad u waydiiso su'aalaha xuquuqda.",
        },
        "is_helper_hosted": True,
    },
    {
        "slug": "general-support",
        "topic": "general_support",
        "titles": {
            "en": "General Sisterhood & Support",
            "am": "አጠቃላይ የእህትማማችነት ድጋፍ",
            "om": "Deeggarsa Obboleewwanii Waliigalaa",
            "ti": "ሓፈሻዊ ሓገዝ ኣሓት",
            "so": "Taageerada Guud ee Walaaltinimada",
        },
        "descriptions": {
            "en": "A calm space to encourage each other, check in, and share safety tips.",
            "am": "እርስ በርስ ለመበረታታት እና የዲጂታል ደህንነት ምክሮችን ለመጋራት።",
            "om": "Bakka tasgabbaa'aa wal jajjabeessuu fi gorsa nageenyaa qooduuf.",
            "ti": "ንሓድሕድ ምትብባዕን ምኽሪ ድሕንነት ምክፋልን።",
            "so": "Meel deggan oo la isku dhiirrigeliyo laguna wadaago talooyinka badbaadada.",
        },
    },
]


def build_engine(database_url: str | None = None) -> Engine:
    url = database_url or get_settings().database_url
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    return create_engine(url, pool_pre_ping=True, connect_args=connect_args)


_engine = build_engine()
SessionLocal = sessionmaker(bind=_engine, autocommit=False, autoflush=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _ensure_post_columns(db: Session) -> None:
    """Backfill poll/question columns on pre-migration dev databases so /circles never 500s."""
    bind = db.get_bind()
    inspector = inspect(bind)
    if "posts" not in inspector.get_table_names():
        return
    cols = {col["name"] for col in inspector.get_columns("posts")}
    if "kind" not in cols:
        db.execute(text("ALTER TABLE posts ADD COLUMN kind VARCHAR(16) NOT NULL DEFAULT 'discussion'"))
    if "poll_options" not in cols:
        json_type = "JSON" if bind.dialect.name == "sqlite" else "JSONB"
        db.execute(text(f"ALTER TABLE posts ADD COLUMN poll_options {json_type}"))
    db.commit()


def _ensure_member_columns(db: Session) -> None:
    """Backfill auth/session columns on pre-migration dev DBs and populate login lookup hashes."""
    bind = db.get_bind()
    inspector = inspect(bind)
    if "members" not in inspector.get_table_names():
        return
    cols = {col["name"] for col in inspector.get_columns("members")}
    ts_type = "DATETIME" if bind.dialect.name == "sqlite" else "TIMESTAMP WITH TIME ZONE"
    if "login_lookup_hash" not in cols:
        db.execute(text("ALTER TABLE members ADD COLUMN login_lookup_hash VARCHAR(64)"))
    if "refresh_token_hash" not in cols:
        db.execute(text("ALTER TABLE members ADD COLUMN refresh_token_hash VARCHAR(64)"))
    if "refresh_expires_at" not in cols:
        db.execute(text(f"ALTER TABLE members ADD COLUMN refresh_expires_at {ts_type}"))
    db.commit()

    # Populate blinded login_lookup_hash for existing verified members so Fayda returning login works immediately.
    legacy_members = db.scalars(
        select(Member).where(
            Member.login_lookup_hash.is_(None),
            Member.revocation_token_enc.is_not(None),
        )
    ).all()
    for member in legacy_members:
        try:
            id_hash = decrypt_token(member.revocation_token_enc or "")
            member.login_lookup_hash = hash_identity(f"login:{id_hash}")
        except Exception:
            continue
    if legacy_members:
        db.commit()


def init_db_and_seed(db: Session, *, seed_demo_analytics: bool = False) -> None:
    """Create schema if needed and populate GREEN referrals, vetted guidance, and topic circles."""
    Base.metadata.create_all(bind=db.get_bind())
    _ensure_post_columns(db)
    _ensure_member_columns(db)

    # 1. Seed GREEN referral directory
    referrals_path = REPO_ROOT / "data" / "vetted" / "referrals.json"
    if referrals_path.exists():
        for entry in json.loads(referrals_path.read_text(encoding="utf-8")):
            existing = db.get(ReferralService, entry["id"])
            if not existing:
                db.add(ReferralService(**entry))

    # 2. Seed vetted guidance docs
    guidance_path = REPO_ROOT / "data" / "vetted" / "guidance.json"
    if guidance_path.exists():
        for doc in json.loads(guidance_path.read_text(encoding="utf-8")):
            existing = db.get(VettedGuidanceDoc, doc["id"])
            if not existing:
                db.add(VettedGuidanceDoc(**doc))

    # 3. Seed partner organization + default legal helper + demo staff accounts (non-production only)
    ewla = db.scalar(select(PartnerOrganization).where(PartnerOrganization.name == "EWLA Partner Network"))
    if not ewla:
        ewla = PartnerOrganization(
            name="EWLA Partner Network",
            org_type="legal_aid",
            is_vetted=True,
        )
        db.add(ewla)
        db.flush()

    settings = get_settings()
    if settings.app_env != "production":
        staff_seeds = [
            ("Mod-Selam", "moderator", None, "demo-mod-pin"),
            ("Helper-EWLA", "helper", "legal_aid", "demo-helper-pin"),
            ("Partner-UNW", "partner_analyst", None, "demo-partner-pin"),
            ("Admin-Core", "admin", None, settings.admin_bootstrap_token or "demo-admin-pin"),
        ]
        for handle, role, helper_role, secret in staff_seeds:
            if not db.scalar(select(Member).where(Member.handle == handle)):
                db.add(
                    Member(
                        handle=handle,
                        role=role,
                        preferred_language="en",
                        helper_org_id=ewla.id if role == "helper" else None,
                        helper_role=helper_role,
                        secret_hash=hash_secret(secret),
                    )
                )
        db.flush()

        # Demo partner vouch code ("EHIT-VOUCH-2026") for FR-1.8 testing
        from app.core.security import hash_identity

        demo_vouch_hash = hash_identity("EHIT-VOUCH-2026")
        if not db.scalar(select(VouchToken).where(VouchToken.token_hash == demo_vouch_hash)):
            db.add(
                VouchToken(
                    token_hash=demo_vouch_hash,
                    partner_org_id=ewla.id,
                    is_redeemed=False,
                )
            )

    legal_helper = db.scalar(select(Member).where(Member.role == "helper"))

    # 4. Seed topic circles
    for circle_data in DEFAULT_CIRCLES:
        if not db.scalar(select(Circle).where(Circle.slug == circle_data["slug"])):
            db.add(
                Circle(
                    slug=circle_data["slug"],
                    topic=circle_data["topic"],
                    titles=circle_data["titles"],
                    descriptions=circle_data["descriptions"],
                    is_helper_hosted=circle_data.get("is_helper_hosted", False),
                    host_helper_id=legal_helper.id
                    if circle_data.get("is_helper_hosted") and legal_helper
                    else None,
                )
            )

    # 5. Optional synthetic baseline analytics cells (>= 10 members per cell so dashboard has non-suppressed baseline)
    if seed_demo_analytics and db.scalar(select(AnalyticsEvent.id).limit(1)) is None:
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        baseline_cells = [
            ("blackmail", "am", "addis_ababa", 14),
            ("harassment", "om", "oromia", 12),
            ("stalking", "am", "amhara", 11),
            ("ncii", "en", "addis_ababa", 10),
        ]
        for abuse_type, lang, region, count in baseline_cells:
            for idx in range(count):
                db.add(
                    AnalyticsEvent(
                        event_date=today,
                        abuse_type=abuse_type,
                        language=lang,
                        region_band=region,
                        anon_member_bucket=f"seed-{abuse_type}-{lang}-{idx}",
                    )
                )

    db.commit()

