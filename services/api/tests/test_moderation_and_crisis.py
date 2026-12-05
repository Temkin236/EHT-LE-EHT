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
    def test_self_pii_warning_offers_redacted_draft_before_posting(self) -> None:
        session = self.register_fayda_member("FAYDA-PII-EDUCATION")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        circles = self.client.get("/circles", headers=headers).json()
        general = next(c for c in circles if c["slug"] == "general-support")
        response = self.client.post(
            f"/circles/{general['id']}/posts",
            headers=headers,
            json={"body": "My number is 0911000000. How can I get help?"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["action"], "warn_self_pii")
        self.assertNotIn("0911000000", response.json()["redacted_preview"])
        self.assertEqual(self.client.get(f"/circles/{general['id']}/posts", headers=headers).json(), [])

    def test_links_and_workplace_are_redacted_before_sharing(self) -> None:
        scan = scan_and_scrub_pii("I work at Private Office. Contact me at https://t.me/example")
        self.assertNotIn("Private Office", scan.redacted_text)
        self.assertNotIn("t.me/example", scan.redacted_text)
        self.assertTrue(scan.self_identifying_warnings)

    def test_pii_scrubber_strips_identifiers_before_gemini_sd3(self) -> None:
        text = "ስሜ ትግስት ነው ስልኬ 0911000000 እና @tigist_demo ወይም https://t.me/test123 ነው"
        scan = scan_and_scrub_pii(text)
        self.assertTrue(scan.contains_self_disclosure)
        self.assertNotIn("0911000000", scan.redacted_text)
        self.assertNotIn("@tigist_demo", scan.redacted_text)
        self.assertNotIn("https://t.me/test123", scan.redacted_text)
        self.assertNotIn("ትግስት", scan.redacted_text)

    def test_gemini_mock_is_called_with_scrubbed_text_and_failover(self) -> None:
        os.environ["GEMINI_API_KEYS"] = "failing-key-1,working-key-2"
        get_settings.cache_clear()
        session = self.register_fayda_member("FAYDA-GEMINI-MOCK")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        circles = self.client.get("/circles", headers=headers).json()
        general = next(c for c in circles if c["slug"] == "general-support")

        attempted_keys = []
        captured = {}

        class FakeModels:
            def __init__(self, key: str):
                self.key = key

            def generate_content(self, **kwargs):
                attempted_keys.append(self.key)
                if self.key == "failing-key-1":
                    raise RuntimeError("Simulated 429 quota exhaustion")
                captured.update(kwargs)
                return SimpleNamespace(
                    text='{"language":"am","script":"geez","is_survivor_disclosure_only":true,"categories":["survivor_disclosure"],"crisis_signals":["blackmail"],"severity":"none","confidence":0.95,"reason":"Survivor disclosure"}'
                )

        class FakeClient:
            def __init__(self, api_key: str, **_kwargs):
                self.models = FakeModels(api_key)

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
        self.assertEqual(attempted_keys, ["failing-key-1", "working-key-2"])
        self.assertNotIn("0911223344", captured["contents"])
        self.assertEqual(resp.json()["action"], "publish_with_private_crisis")

    def test_groq_failover_runs_when_all_gemini_keys_fail(self) -> None:
        os.environ["GEMINI_API_KEY"] = "failing-gemini-key"
        os.environ["GROQ_API_KEY"] = "failing-groq-1"
        os.environ["GROQ_API_KEY_2"] = "working-groq-2"
        get_settings.cache_clear()
        session = self.register_fayda_member("FAYDA-GROQ-FAILOVER")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        circles = self.client.get("/circles", headers=headers).json()
        general = next(c for c in circles if c["slug"] == "general-support")

        class AlwaysFailModels:
            def generate_content(self, **_kwargs):
                raise RuntimeError("Gemini 503 unavailable")

        class AlwaysFailClient:
            def __init__(self, **_kwargs):
                self.models = AlwaysFailModels()

        groq_calls = []

        class FakeHttpResponse:
            def __init__(self, status_code: int, payload: dict):
                self.status_code = status_code
                self._payload = payload

            def raise_for_status(self) -> None:
                if self.status_code >= 400:
                    raise RuntimeError(f"HTTP {self.status_code}")

            def json(self) -> dict:
                return self._payload

        def fake_httpx_post(url, headers=None, json=None, timeout=None):
            groq_calls.append(headers["Authorization"])
            if headers["Authorization"] == "Bearer failing-groq-1":
                return FakeHttpResponse(429, {})
            return FakeHttpResponse(
                200,
                {
                    "choices": [
                        {
                            "message": {
                                "content": '{"language":"en","script":"latin","is_survivor_disclosure_only":true,"categories":["survivor_disclosure"],"crisis_signals":["blackmail"],"severity":"none","confidence":0.91,"reason":"Groq failover classified survivor disclosure"}'
                            }
                        }
                    ]
                },
            )

        with patch("app.services.moderation.genai.Client", AlwaysFailClient), patch(
            "app.services.llm_client.httpx.post", side_effect=fake_httpx_post
        ):
            resp = self.client.post(
                f"/circles/{general['id']}/posts",
                headers=headers,
                json={"body": "Someone is blackmailing me online", "confirm_self_pii": True},
            )
        self.assertEqual(resp.status_code, 200, resp.text)
        self.assertEqual(groq_calls, ["Bearer failing-groq-1", "Bearer working-groq-2"])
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

        # Friendly greeting / general chat must respond warmly, never dump privacy/rules boilerplate
        greeting = self.client.post(
            "/companion/chat",
            headers=headers,
            json={"message": "hiii", "language": "en", "history": [{"role": "user", "text": "hello"}]},
        )
        self.assertEqual(greeting.status_code, 200, greeting.text)
        self.assertNotIn("Your Privacy, Community Rules", greeting.json()["reply"])

        # Circle matching endpoint suggests relevant topic circles & safe steps
        match = self.client.post(
            "/circles/match",
            headers=headers,
            json={"situation": "Someone on Telegram is threatening to leak my photo for money", "language": "en"},
        )
        self.assertEqual(match.status_code, 200, match.text)
        matched_slugs = [c["slug"] for c in match.json()["suggested_circles"]]
        self.assertIn("blackmail-sextortion", matched_slugs)

        # Acute self-harm / crisis distress must return immediate crisis support, never community rules
        distress = self.client.post(
            "/companion/chat",
            headers=headers,
            json={"message": "I want to die", "language": "en"},
        )
        self.assertEqual(distress.status_code, 200, distress.text)
        d_data = distress.json()
        self.assertEqual(d_data["model_used"], "acute-crisis-safety-response")
        self.assertNotIn("Your Privacy, Community Rules", d_data["reply"])
        self.assertIn("9043", str(d_data["referrals"]))
        self.assertIn("991", str(d_data["referrals"]))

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

    def test_companion_matches_and_preserves_all_five_languages(self) -> None:
        session = self.register_fayda_member("FAYDA-LANG-5")
        headers = {"Authorization": f"Bearer {session['access_token']}"}

        # Even if UI sends language='en', starting in Amharic replies in Amharic and preserves it on short follow-ups
        am_first = self.client.post(
            "/companion/chat",
            headers=headers,
            json={"message": "ሰላም እህቴ ደህና ነሽ?", "language": "en"},
        )
        self.assertEqual(am_first.status_code, 200, am_first.text)
        self.assertEqual(am_first.json()["language"], "am")
        self.assertRegex(am_first.json()["reply"], r"[\u1200-\u137F]")

        am_followup = self.client.post(
            "/companion/chat",
            headers=headers,
            json={
                "message": "ok",
                "language": "en",
                "history": [
                    {"role": "user", "text": "ሰላም እህቴ"},
                    {"role": "assistant", "text": am_first.json()["reply"]},
                ],
            },
        )
        self.assertEqual(am_followup.status_code, 200, am_followup.text)
        self.assertEqual(am_followup.json()["language"], "am")

        # Starting in Afaan Oromoo (even with UI language='am') replies in Afaan Oromoo and preserves it
        om_first = self.client.post(
            "/companion/chat",
            headers=headers,
            json={"message": "Akkam obboleettii koo, nagaa keetii?", "language": "am"},
        )
        self.assertEqual(om_first.status_code, 200, om_first.text)
        self.assertEqual(om_first.json()["language"], "om")
        self.assertIn("obboleettii", om_first.json()["reply"].lower())

        om_followup = self.client.post(
            "/companion/chat",
            headers=headers,
            json={
                "message": "123?",
                "language": "am",
                "history": [
                    {"role": "user", "text": "Akkam obboleettii koo"},
                    {"role": "assistant", "text": om_first.json()["reply"]},
                ],
            },
        )
        self.assertEqual(om_followup.status_code, 200, om_followup.text)
        self.assertEqual(om_followup.json()["language"], "om")

        # Tigrinya, Somali, and English
        ti_resp = self.client.post(
            "/companion/chat",
            headers=headers,
            json={"message": "ከመይ ኣለኺ ሓብተይ?", "language": "en"},
        )
        self.assertEqual(ti_resp.status_code, 200, ti_resp.text)
        self.assertEqual(ti_resp.json()["language"], "ti")
        self.assertIn("ሓብተይ", ti_resp.json()["reply"])

        so_resp = self.client.post(
            "/companion/chat",
            headers=headers,
            json={"message": "Salaan walaal, sidee tahay?", "language": "am"},
        )
        self.assertEqual(so_resp.status_code, 200, so_resp.text)
        self.assertEqual(so_resp.json()["language"], "so")
        self.assertIn("walaal", so_resp.json()["reply"].lower())

        en_resp = self.client.post(
            "/companion/chat",
            headers=headers,
            json={"message": "Hello sister, how are you?", "language": "am"},
        )
        self.assertEqual(en_resp.status_code, 200, en_resp.text)
        self.assertEqual(en_resp.json()["language"], "en")

        # Verify LLM prompt receives strict target language instruction when API key is configured
        captured_instructions: list[str] = []

        def fake_structured_json(**kwargs):
            captured_instructions.append(kwargs["system_instruction"])
            from app.services.companion import CompanionStructuredReply
            return (
                CompanionStructuredReply(
                    reply="Akkam obboleettii koo, ani asuma si waliin jira.",
                    safe_steps=[],
                    cited_guidance_ids=[],
                    needs_helplines=False,
                ),
                "mock-gemini",
            )

        os.environ["GEMINI_API_KEY"] = "fake-key-for-lang-test"
        get_settings.cache_clear()
        try:
            with patch("app.services.companion.generate_structured_json", side_effect=fake_structured_json):
                llm_om = self.client.post(
                    "/companion/chat",
                    headers=headers,
                    json={"message": "Namni tokko suuraa koo maxxansa jedhee na doorsisaa jira", "language": "en"},
                )
                self.assertEqual(llm_om.status_code, 200, llm_om.text)
                self.assertEqual(llm_om.json()["language"], "om")
                self.assertIn("Afaan Oromoo", captured_instructions[0])
        finally:
            os.environ["GEMINI_API_KEY"] = ""
            get_settings.cache_clear()

