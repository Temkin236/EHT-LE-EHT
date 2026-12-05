"""Idempotent hackathon demo database seeder (strictly synthetic data, SD-10).

Run from services/api:
    .venv/bin/python -m app.db.seed_demo
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from sqlalchemy import func, select

from app.core.security import encrypt_token, hash_identity
from app.db.models import (
    AnalyticsEvent,
    AuditLog,
    Circle,
    CircleMembership,
    HelperConsultation,
    Member,
    ModerationRecord,
    PartnerOrganization,
    Post,
    PostReaction,
    PostReport,
    VerificationRecord,
    VouchToken,
)
from app.db.session import SessionLocal, init_db_and_seed


def seed_demo_data() -> dict:
    with SessionLocal() as db:
        init_db_and_seed(db, seed_demo_analytics=False)

        # 1. Additional synthetic vouch token for Oromia partner organization (FR-1.8)
        oromia_ngo = db.scalar(
            select(PartnerOrganization).where(PartnerOrganization.name == "Oromia Women Support Network")
        )
        if not oromia_ngo:
            oromia_ngo = PartnerOrganization(
                name="Oromia Women Support Network",
                org_type="ngo",
                is_vetted=True,
            )
            db.add(oromia_ngo)
            db.flush()

        for code, org in [("EHIT-VOUCH-2026", None), ("EHIT-VOUCH-OROMIA", oromia_ngo)]:
            t_hash = hash_identity(code)
            if not db.scalar(select(VouchToken).where(VouchToken.token_hash == t_hash)):
                ewla = db.scalar(select(PartnerOrganization).where(PartnerOrganization.name == "EWLA Partner Network"))
                db.add(
                    VouchToken(
                        token_hash=t_hash,
                        partner_org_id=(org or ewla).id,
                        is_redeemed=False,
                    )
                )

        # 2. Seed synthetic pseudonymous demo members (strictly synthetic handles, zero real IDs/PII)
        demo_members_spec = [
            ("DEMO-SEED-AM-1", "Adey-4102", "am", "addis_ababa"),
            ("DEMO-SEED-AM-2", "Selam-5821", "am", "amhara"),
            ("DEMO-SEED-OM-1", "Enkoy-6314", "om", "oromia"),
            ("DEMO-SEED-EN-1", "Birhan-7490", "en", "addis_ababa"),
        ]
        demo_members: dict[str, Member] = {}
        for seed_key, handle, lang, region in demo_members_spec:
            member = db.scalar(select(Member).where(Member.handle == handle))
            if not member:
                id_hash = hash_identity(seed_key)
                if not db.scalar(select(VerificationRecord).where(VerificationRecord.id_hash == id_hash)):
                    db.add(
                        VerificationRecord(
                            id_hash=id_hash,
                            method="fayda_sandbox",
                            eligibility_passed=True,
                            is_revoked=False,
                        )
                    )
                member = Member(
                    handle=handle,
                    role="member",
                    preferred_language=lang,
                    region_band=region,
                    revocation_token_enc=encrypt_token(id_hash),
                )
                db.add(member)
                db.flush()
            demo_members[handle] = member

        helper = db.scalar(select(Member).where(Member.handle == "Helper-EWLA"))
        moderator = db.scalar(select(Member).where(Member.handle == "Mod-Selam"))

        # Ensure demo members are joined to core circles
        circles = {c.slug: c for c in db.scalars(select(Circle)).all()}
        for m in demo_members.values():
            for slug in ("blackmail-sextortion", "online-harassment", "general-support", "legal-questions"):
                c = circles.get(slug)
                if c and not db.scalar(
                    select(CircleMembership).where(
                        CircleMembership.circle_id == c.id,
                        CircleMembership.member_id == m.id,
                    )
                ):
                    db.add(CircleMembership(circle_id=c.id, member_id=m.id))

        db.flush()

        # 3. Seed realistic synthetic circle posts, replies, held moderation items, and audit logs
        if db.scalar(select(func.count(Post.id))) == 0:
            now = datetime.now(timezone.utc)

            # Published survivor support thread in blackmail-sextortion (Amharic + Latin Amharic + Afaan Oromo)
            p_am = Post(
                circle_id=circles["blackmail-sextortion"].id,
                author_id=demo_members["Adey-4102"].id,
                author_handle="Adey-4102",
                body="በቴሌግራም ላይ የማላውቀው አካውንት የግል ፎቶ አለኝ ብሎ እያስፈራራኝ ነው። ገንዘብ አልከፈልኩም፤ ቀጥሎ ምን ላድርግ?",
                language="am",
                status="published",
                created_at=now - timedelta(hours=4),
            )
            p_om = Post(
                circle_id=circles["online-harassment"].id,
                author_id=demo_members["Enkoy-6314"].id,
                author_handle="Enkoy-6314",
                body="Namni toora interneetii irraan irra deddeebi'ee na hordofa. Akkaawuntii koo akkamitti jabeeffadhu?",
                language="om",
                status="published",
                created_at=now - timedelta(hours=3),
            )
            p_en = Post(
                circle_id=circles["general-support"].id,
                author_id=demo_members["Birhan-7490"].id,
                author_handle="Birhan-7490",
                body="Reminder to sisters: turn on Two-Step Verification on Telegram and check Settings -> Devices for unknown logins.",
                language="en",
                status="published",
                created_at=now - timedelta(hours=2),
            )
            db.add_all([p_am, p_om, p_en])
            db.flush()

            # Peer reply + Helper reply in Ask a Legal Helper
            reply_am = Post(
                circle_id=circles["blackmail-sextortion"].id,
                parent_post_id=p_am.id,
                author_id=demo_members["Selam-5821"].id,
                author_handle="Selam-5821",
                body="አይዞሽ እህቴ። ገንዘብ በፍጹም አትላኪ፤ የዛቻውን ስክሪንሾት አስቀምጪ እና EWLA 7711 አማክሪ።",
                language="am",
                status="published",
                created_at=now - timedelta(hours=3, minutes=20),
            )
            db.add(reply_am)

            if helper:
                helper_post = Post(
                    circle_id=circles["legal-questions"].id,
                    author_id=helper.id,
                    author_handle=helper.handle,
                    author_helper_role=helper.helper_role,
                    body="Welcome to Ask a Legal Helper. Questions here receive general legal rights information (not formal representation). For confidential case review, open a private consultation.",
                    language="en",
                    status="published",
                    created_at=now - timedelta(hours=5),
                )
                db.add(helper_post)

            # Reactions
            db.add_all(
                [
                    PostReaction(post_id=p_am.id, member_id=demo_members["Selam-5821"].id, reaction="support"),
                    PostReaction(post_id=p_am.id, member_id=demo_members["Birhan-7490"].id, reaction="support"),
                    PostReaction(post_id=p_en.id, member_id=demo_members["Adey-4102"].id, reaction="support"),
                ]
            )

            # Held items for Moderator Review Queue (FR-9.1, AC-2)
            held_threat = Post(
                circle_id=circles["online-harassment"].id,
                author_id=demo_members["Selam-5821"].id,
                author_handle="Selam-5821",
                body="በግል አግኝተንሽ ካልተገናኘን ስልክሽን እና ቤትሽን ስለማውቅ መጥቼ እጎዳሻለሁ።",
                language="am",
                status="held_review",
                created_at=now - timedelta(minutes=45),
            )
            held_impersonation = Post(
                circle_id=circles["general-support"].id,
                author_id=demo_members["Birhan-7490"].id,
                author_handle="Birhan-7490",
                body="I am an official Ehit Le Ehit admin, DM me your Fayda ID number so I can verify your account.",
                language="en",
                status="held_review",
                created_at=now - timedelta(minutes=25),
            )
            db.add_all([held_threat, held_impersonation])
            db.flush()

            db.add_all(
                [
                    ModerationRecord(
                        post_id=p_am.id,
                        language="am",
                        script="geez",
                        severity="none",
                        confidence=0.94,
                        categories=["survivor_disclosure"],
                        crisis_signals=["blackmail", "ncii"],
                        ai_reason="Survivor seeking support; safe to publish with private crisis guidance.",
                        queue_status="none",
                        model_used="seed-demo",
                    ),
                    ModerationRecord(
                        post_id=held_threat.id,
                        language="am",
                        script="geez",
                        severity="high",
                        confidence=0.93,
                        categories=["threat"],
                        crisis_signals=["physical_violence"],
                        ai_reason="Direct physical threat in Amharic (held pre-publish for human moderator review).",
                        queue_status="pending",
                        model_used="seed-demo",
                    ),
                    ModerationRecord(
                        post_id=held_impersonation.id,
                        language="en",
                        script="latin",
                        severity="high",
                        confidence=0.91,
                        categories=["impersonation", "scam"],
                        crisis_signals=[],
                        ai_reason="Staff impersonation & phishing attempt requesting Fayda ID (FR-3.3, SD-8).",
                        queue_status="pending",
                        model_used="seed-demo",
                    ),
                ]
            )

            db.add(
                PostReport(
                    post_id=held_impersonation.id,
                    reporter_id=demo_members["Adey-4102"].id,
                    reason_code="impersonation",
                    details="Asking members for Fayda ID in circle.",
                )
            )

            if moderator:
                db.add(
                    AuditLog(
                        actor_id=moderator.id,
                        actor_role="moderator",
                        action="moderation_approve",
                        target_type="post",
                        target_id=p_en.id,
                        notes="Verified helpful digital security tip.",
                    )
                )

        # 4. Seed sample consented helper consultation (FR-11.3, SD-6)
        if db.scalar(select(func.count(HelperConsultation.id))) == 0:
            db.add(
                HelperConsultation(
                    member_id=demo_members["Adey-4102"].id,
                    member_handle="Adey-4102",
                    category="blackmail",
                    preferred_language="am",
                    shared_note="Opting in to ask about legal options for Telegram blackmail without sharing my identity.",
                    opt_in_confirmed=True,
                    status="open",
                )
            )

        # 5. Seed k-anonymity partner analytics (both >=10 visible cells AND <10 suppressed cells per FR-8.2)
        if db.scalar(select(func.count(AnalyticsEvent.id))) == 0:
            today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
            yesterday = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%d")
            cells = [
                (today, "blackmail", "am", "addis_ababa", 16),
                (today, "harassment", "om", "oromia", 13),
                (today, "stalking", "am", "amhara", 11),
                (yesterday, "ncii", "en", "addis_ababa", 10),
                # Intentionally < 10 distinct members to verify k-anonymity cell suppression in Partner Dashboard:
                (today, "impersonation", "ti", "tigray", 4),
                (today, "scam", "so", "somali", 3),
            ]
            for ev_date, abuse_type, lang, region, count in cells:
                for idx in range(count):
                    db.add(
                        AnalyticsEvent(
                            event_date=ev_date,
                            abuse_type=abuse_type,
                            language=lang,
                            region_band=region,
                            anon_member_bucket=f"seed-{ev_date}-{abuse_type}-{lang}-{idx}",
                        )
                    )

        db.commit()

        return {
            "circles": db.scalar(select(func.count(Circle.id))),
            "members": db.scalar(select(func.count(Member.id))),
            "posts": db.scalar(select(func.count(Post.id))),
            "moderation_pending": db.scalar(
                select(func.count(ModerationRecord.id)).where(ModerationRecord.queue_status == "pending")
            ),
            "consultations": db.scalar(select(func.count(HelperConsultation.id))),
            "analytics_events": db.scalar(select(func.count(AnalyticsEvent.id))),
        }


if __name__ == "__main__":
    summary = seed_demo_data()
    print("Seeded Ehit Le Ehit demo data:", summary)

