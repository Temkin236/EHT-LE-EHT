"""Member-selected report export and consented helper sharing."""

from __future__ import annotations

from io import BytesIO

from pypdf import PdfReader
from sqlalchemy import select

from app.db.models import AuditLog, HelperConsultation
from tests.base_case import ApiTestCase


class IncidentReportTests(ApiTestCase):
    def test_report_pdf_is_authenticated_ordered_and_not_saved(self) -> None:
        session = self.register_fayda_member("FAYDA-REPORT-DEMO")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        entry = lambda platform, occurred, text: {
            "platform": platform,
            "occurred_at": occurred,
            "captured_at": "2026-12-05T12:00:00+03:00",
            "note": "Saved a copy",
            "file_name": "synthetic.png",
            "file_sha256": "a" * 64,
            "hash_source": "original_file",
            "transcript": text,
            "categories": ["survivor_disclosure"],
            "crisis_signals": ["blackmail"],
            "severity": "none",
        }
        payload = {
            "summary": "Two synthetic blackmail messages (ሰላም እህቴ)",
            "actions_taken": "Changed password",
            "case_category": "blackmail",
            "transcript_mode": "redacted",
            "complaint_draft": "Please review my account and advise on safe next steps.",
            "entries": [
                entry("Telegram", "2026-12-04T10:00:00+03:00", "Contact [PHONE]"),
                entry("SMS", "2026-12-03T09:00:00+03:00", "Threat message - ማስፈራሪያ"),
            ],
        }
        self.assertIn(self.client.post("/evidence/report.pdf", json=payload).status_code, (401, 403))
        response = self.client.post("/evidence/report.pdf", headers=headers, json=payload)
        self.assertEqual(response.status_code, 200, response.text[:300] if response.status_code != 200 else "")
        self.assertEqual(response.headers["content-type"], "application/pdf")
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertTrue(response.content.startswith(b"%PDF"))
        text = "\n".join(page.extract_text() or "" for page in PdfReader(BytesIO(response.content)).pages)
        self.assertIn("Two synthetic blackmail messages", text)
        self.assertIn("ሰላም እህቴ", text)
        self.assertIn("ማስፈራሪያ", text)
        self.assertNotIn("\x00", text)
        self.assertIn("Optional complaint draft", text)
        self.assertLess(text.index("SMS"), text.index("Telegram"))
        self.assertNotIn("0911000000", text)
        with self.TestingSession() as db:
            self.assertEqual(db.scalars(select(HelperConsultation)).all(), [])

    def test_helper_receives_only_opted_in_redacted_note_and_other_helper_cannot_open_assigned_case(self) -> None:
        session = self.register_fayda_member("FAYDA-HELPER-REPORT")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        denied = self.client.post("/consultations", headers=headers, json={
            "category": "legal_aid", "preferred_language": "en", "shared_note": "My phone is 0911000000", "opt_in_confirmed": False,
        })
        self.assertEqual(denied.status_code, 400)
        created = self.client.post("/consultations", headers=headers, json={
            "category": "legal_aid", "preferred_language": "en", "shared_note": "My phone is 0911000000", "opt_in_confirmed": True,
        })
        self.assertEqual(created.status_code, 201, created.text)
        self.assertNotIn("0911000000", created.json()["shared_note"])

        helper_one = self.staff_token("Helper-EWLA", "demo-helper-pin")
        admin = self.staff_token("Admin-Core", "demo-admin-pin")
        admin_headers = {"Authorization": f"Bearer {admin}"}
        onboarded = self.client.post("/admin/helpers", headers=admin_headers, json={
            "handle": "Helper-Second", "organization_name": "Demo Legal Aid", "helper_role": "legal_aid", "secret": "second-demo-pin",
        })
        self.assertEqual(onboarded.status_code, 201, onboarded.text)
        helper_two = self.staff_token("Helper-Second", "second-demo-pin")
        consultation_id = created.json()["id"]
        response = self.client.post(
            f"/helpers/consultations/{consultation_id}/respond",
            headers={"Authorization": f"Bearer {helper_one}"},
            json={"response_text": "A helper will contact you through this app.", "status": "assigned"},
        )
        self.assertEqual(response.status_code, 200, response.text)
        second_queue = self.client.get("/helpers/consultations", headers={"Authorization": f"Bearer {helper_two}"})
        self.assertEqual(second_queue.status_code, 200)
        self.assertNotIn(consultation_id, str(second_queue.json()))
        forbidden = self.client.post(
            f"/helpers/consultations/{consultation_id}/respond",
            headers={"Authorization": f"Bearer {helper_two}"},
            json={"response_text": "Trying to read", "status": "assigned"},
        )
        self.assertEqual(forbidden.status_code, 403)
        with self.TestingSession() as db:
            self.assertTrue(db.scalars(select(AuditLog).where(AuditLog.action == "helper_respond_consultation")).all())

    def test_report_pdf_rejects_non_abusive_only_entries(self) -> None:
        session = self.register_fayda_member("FAYDA-REPORT-NONABUSIVE")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        payload = {
            "summary": "Casual hello",
            "case_category": "rights_and_privacy",
            "transcript_mode": "redacted",
            "entries": [
                {
                    "platform": "Telegram",
                    "occurred_at": "2026-12-04T10:00:00+03:00",
                    "captured_at": "2026-12-05T12:00:00+03:00",
                    "note": "",
                    "file_name": "",
                    "file_sha256": "b" * 64,
                    "hash_source": "submitted_text",
                    "transcript": "hello",
                    "categories": ["non_abusive"],
                    "crisis_signals": [],
                    "severity": "none",
                    "document_worthy": False,
                }
            ],
        }
        rejected = self.client.post("/evidence/report.pdf", headers=headers, json=payload)
        self.assertEqual(rejected.status_code, 400, rejected.text)
        self.assertIn("non-abusive", rejected.json()["detail"].lower())
