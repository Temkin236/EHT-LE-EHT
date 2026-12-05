"""Tests for PII scrubbing, Gemini moderation routing, grounded companion, and k-anonymity."""

from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch

from app.core.config import get_settings
from app.db.models import Post
from app.services.analytics import record_anonymized_event
from app.services.pii import scan_and_scrub_pii
from tests.base_case import ApiTestCase


class ModerationAndCompanionTests(ApiTestCase):
    def test_pii_scrubber_strips_identifiers_before_gemini_sd3(self) -> None:
        text = "ስሜ ትግስት ነው ስልኬ 0911000000 እና @tigist_demo ወይም https://t.me/test123 ነው"
        scan = scan_and_scrub_pii(text)
        self.assertTrue(scan.contains_self_disclosure)
        self.assertNotIn("0911000000", scan.redacted_text)
        self.assertNotIn("@tigist_demo", scan.redacted_text)
        self.assertNotIn("https://t.me/test123", scan.redacted_text)
        self.assertNotIn("ትግስት", scan.redacted_text)

    def test_gemini_mock_is_called_with_store_false_and_scrubbed_text(self) -> None:
        os.environ["GEMINI_API_KEY"] = "test-key-only"
        get_settings.cache_clear()
        session = self.register_fayda_member("FAYDA-GEMINI-MOCK")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        circles = self.client.get("/circles", headers=headers).json()
        general = next(c for c in circles if c["slug"] == "general-support")

        captured = {}

        class FakeInteractions:
            def create(self, **kwargs):
                captured.update(kwargs)
                return SimpleNamespace(
                    output_text='{"language":"am","script":"geez","is_survivor_disclosure_only":true,"categories":["survivor_disclosure"],"crisis_signals":["blackmail"],"severity":"none","confidence":0.95,"reason":"Survivor disclosure"}'
                )

        class FakeClient:
            def __init__(self, **_kwargs):
                self.interactions = FakeInteractions()

        with patch("app.services.moderation.genai.Client", FakeClient):
            resp = self.client.post(
                f"/circles/{general['id']}/posts",
                headers=headers,
                json={
                    "body": "My phone 0911223344 is being blackmailed on Telegram",
                    "confirm_self_pii": True,
                },
            )
        self.assertEqual(resp.status_code, 200, resp.text)
        self.assertFalse(captured["store"])
        self.assertNotIn("0911223344", captured["input"])
        self.assertEqual(resp.json()["action"], "publish_with_private_crisis")

    def test_image_blocking_disappearing_messages_and_named_offender_rule(self) -> None:
        session = self.register_fayda_member("FAYDA-CIRCLE-RULES")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        circles = self.client.get("/circles", headers=headers).json()
        general = next(c for c in circles if c["slug"] == "general-support")

        # FR-2.6: Images blocked in circles
        img_resp = self.client.post(
            f"/circles/{general['id']}/posts",
            headers=headers,
            json={"body": "Look at this", "has_image_attachment": True},
        )
        self.assertEqual(img_resp.status_code, 400)

        # FR-3.8: Named offender criminal accusation blocked with private support guidance
        acc_resp = self.client.post(
            f"/circles/{general['id']}/posts",
            headers=headers,
            json={"body": "ይህ ሰውዬ አበበ ከበደ የሚባል የ22 ማዞሪያ ነዋሪ ሴቶችን ያስገድዳል ስልኩ 0922000000 ነው"},
        )
        self.assertEqual(acc_resp.status_code, 200)
        self.assertEqual(acc_resp.json()["action"], "block_named_offender")
        self.assertIsNotNone(acc_resp.json()["private_crisis_guidance"])

        # FR-2.3: Disappearing messages expire when expires_at passes
        ttl_resp = self.client.post(
            f"/circles/{general['id']}/posts",
            headers=headers,
            json={"body": "Temporary safe check-in", "disappear_after_hours": 1},
        )
        self.assertEqual(ttl_resp.status_code, 200)
        pid = ttl_resp.json()["post"]["id"]
        with self.TestingSession() as db:
            p = db.get(Post, pid)
            p.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
            db.commit()
        feed = self.client.get(f"/circles/{general['id']}/posts", headers=headers).json()
        self.assertFalse(any(item["id"] == pid for item in feed))

    def test_grounded_companion_and_k_anonymity_suppression(self) -> None:
        session = self.register_fayda_member("FAYDA-COMPANION-1")
        headers = {"Authorization": f"Bearer {session['access_token']}"}

        comp = self.client.post(
            "/companion/chat",
            headers=headers,
            json={"message": "Someone is blackmailing me on Telegram, what should I do?", "language": "am"},
        )
        self.assertEqual(comp.status_code, 200, comp.text)
        data = comp.json()
        self.assertTrue(len(data["cited_guidance"]) >= 1)
        self.assertTrue(len(data["referrals"]) >= 1)
        self.assertIn("7711", str(data["referrals"]))

        # K-anonymity (FR-8.2): cell with 9 distinct members is suppressed; cell with 10 is visible
        with self.TestingSession() as db:
            for i in range(9):
                record_anonymized_event(
                    db,
                    abuse_type="stalking",
                    language="ti",
                    region_band="tigray",
                    member_id=f"small-m-{i}",
                )
            for i in range(10):
                record_anonymized_event(
                    db,
                    abuse_type="blackmail",
                    language="am",
                    region_band="addis_ababa",
                    member_id=f"large-m-{i}",
                )
            db.commit()

        partner_tok = self.staff_token("Partner-UNW", "demo-partner-pin")
        trends = self.client.get(
            "/analytics/trends",
            headers={"Authorization": f"Bearer {partner_tok}"},
        )
        self.assertEqual(trends.status_code, 200)
        body = trends.json()
        self.assertEqual(body["min_group_size"], 10)
        self.assertEqual(body["suppressed_cells"], 1)
        self.assertEqual(len(body["cells"]), 1)
        self.assertEqual(body["cells"][0]["abuse_type"], "blackmail")
        self.assertEqual(body["cells"][0]["distinct_members"], 10)

