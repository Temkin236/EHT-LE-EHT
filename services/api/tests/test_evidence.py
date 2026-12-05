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
        self.assertIsNotNone(payload["guidance"])
        with self.TestingSession() as db:
            self.assertEqual(db.query(Post).count(), 0)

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
