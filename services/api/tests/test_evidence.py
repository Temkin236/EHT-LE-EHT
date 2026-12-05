"""Evidence analysis returns useful results without creating server-held evidence records."""

from __future__ import annotations

import hashlib
from io import BytesIO
from unittest.mock import patch

from PIL import Image

from app.db.models import Post
from tests.base_case import ApiTestCase


class EvidenceTests(ApiTestCase):
    def test_requires_member_and_redacts_text(self) -> None:
        denied = self.client.post("/evidence/analyze", data={"text": "Help me"})
        self.assertIn(denied.status_code, (401, 403))

        session = self.register_fayda_member("FAYDA-EVIDENCE-TEXT")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        message = "Someone is blackmailing me. My number is 0911000000."
        result = self.client.post("/evidence/analyze", headers=headers, data={"text": message, "language": "en"})
        self.assertEqual(result.status_code, 200, result.text)
        payload = result.json()
        self.assertEqual(payload["file_sha256"], hashlib.sha256(message.encode()).hexdigest())
        self.assertEqual(payload["hash_source"], "submitted_text")
        self.assertNotIn("0911000000", payload["redacted_text"])
        self.assertIn("blackmail", payload["assessment"]["crisis_signals"])
        self.assertTrue(payload["assessment"]["document_worthy"])
        self.assertTrue(payload["assessment"]["report_recommended"])
        self.assertTrue(len(payload["assessment"]["advice"]) > 20)
        self.assertIsNotNone(payload["guidance"])
        with self.TestingSession() as db:
            self.assertEqual(db.query(Post).count(), 0)

    def test_benign_text_advises_no_documentation_and_context_note_overrides(self) -> None:
        session = self.register_fayda_member("FAYDA-EVIDENCE-BENIGN")
        headers = {"Authorization": f"Bearer {session['access_token']}"}

        benign = self.client.post("/evidence/analyze", headers=headers, data={"text": "hello", "language": "en"})
        self.assertEqual(benign.status_code, 200, benign.text)
        b_data = benign.json()
        self.assertEqual(b_data["assessment"]["verdict"], "benign_no_need")
        self.assertFalse(b_data["assessment"]["document_worthy"])
        self.assertFalse(b_data["assessment"]["report_recommended"])
        self.assertEqual(b_data["assessment"]["categories"], ["non_abusive"])
        self.assertIn("do not need to document", b_data["assessment"]["advice"].lower())
        self.assertIsNone(b_data["guidance"])

        unclear = self.client.post("/evidence/analyze", headers=headers, data={"text": "call me tonight", "language": "en"})
        self.assertEqual(unclear.status_code, 200, unclear.text)
        u_data = unclear.json()
        self.assertEqual(u_data["assessment"]["verdict"], "needs_context")
        self.assertFalse(u_data["assessment"]["document_worthy"])
        self.assertFalse(u_data["assessment"]["report_recommended"])

        contextual = self.client.post(
            "/evidence/analyze",
            headers=headers,
            data={
                "text": "hello",
                "note": "He created a fake account to message me after I blocked him",
                "language": "en",
            },
        )
        self.assertEqual(contextual.status_code, 200, contextual.text)
        c_data = contextual.json()
        self.assertEqual(c_data["assessment"]["verdict"], "document_recommended")
        self.assertTrue(c_data["assessment"]["document_worthy"])
        self.assertTrue(c_data["assessment"]["report_recommended"])
        self.assertIn("stalking", c_data["assessment"]["crisis_signals"])
        self.assertIsNotNone(c_data["guidance"])

    def test_evidence_llm_scrubs_pii_before_analysis(self) -> None:
        import os
        from app.core.config import get_settings
        from app.services.evidence_ai import GeminiEvidenceOutput

        session = self.register_fayda_member("FAYDA-EVIDENCE-LLM")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        captured_prompts: list[str] = []

        def fake_structured(**kwargs):
            captured_prompts.append(kwargs["user_prompt"])
            return (
                GeminiEvidenceOutput(
                    verdict="benign_no_need",
                    document_worthy=False,
                    report_recommended=False,
                    categories=["non_abusive"],
                    crisis_signals=[],
                    severity="none",
                    confidence=0.95,
                    reason="Friendly message only.",
                    advice="No need to save or report a casual hello.",
                    action_steps=["Only document abusive or unwanted contact."],
                ),
                "mock-gemini",
            )

        os.environ["GEMINI_API_KEY"] = "test-key"
        get_settings.cache_clear()
        try:
            with patch("app.services.evidence_ai.generate_structured_json", side_effect=fake_structured):
                resp = self.client.post(
                    "/evidence/analyze",
                    headers=headers,
                    data={"text": "Hello my phone is 0911000000", "language": "en"},
                )
        finally:
            os.environ["GEMINI_API_KEY"] = ""
            get_settings.cache_clear()

        self.assertEqual(resp.status_code, 200, resp.text)
        self.assertEqual(len(captured_prompts), 1)
        self.assertNotIn("0911000000", captured_prompts[0])
        self.assertFalse(resp.json()["assessment"]["document_worthy"])
        self.assertEqual(resp.json()["assessment"]["model_used"], "mock-gemini")

    def test_image_hash_ocr_and_manual_fallback(self) -> None:
        session = self.register_fayda_member("FAYDA-EVIDENCE-IMAGE")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        image = Image.new("RGB", (100, 40), "white")
        output = BytesIO()
        image.save(output, format="PNG")
        screenshot = output.getvalue()
        with patch("app.routers.evidence.extract_text_from_image", return_value="Someone is stalking me"):
            result = self.client.post(
                "/evidence/analyze", headers=headers,
                files={"file": ("screenshot.png", screenshot, "image/png")},
                data={"language": "en"},
            )
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(result.json()["file_sha256"], hashlib.sha256(screenshot).hexdigest())
        self.assertEqual(result.json()["transcript_source"], "ocr")

        from app.services.evidence_ocr import OcrUnavailable
        with patch("app.routers.evidence.extract_text_from_image", side_effect=OcrUnavailable()):
            fallback = self.client.post(
                "/evidence/analyze", headers=headers,
                files={"file": ("screenshot.png", screenshot, "image/png")},
                data={"text": "I saved this screenshot", "language": "en"},
            )
        self.assertEqual(fallback.status_code, 200, fallback.text)
        self.assertEqual(fallback.json()["ocr_status"], "unavailable")
        self.assertEqual(fallback.json()["transcript_source"], "manual")

    def test_rejects_unreadable_image(self) -> None:
        session = self.register_fayda_member("FAYDA-EVIDENCE-INVALID")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        result = self.client.post(
            "/evidence/analyze", headers=headers,
            files={"file": ("fake.png", b"not a picture", "image/png")},
            data={"text": "manual transcription", "language": "en"},
        )
        self.assertEqual(result.status_code, 400, result.text)
