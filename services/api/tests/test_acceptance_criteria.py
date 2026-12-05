"""End-to-end verification of SRS Section 11 Acceptance Criteria (AC-1 through AC-6)."""

from __future__ import annotations

from tests.base_case import ApiTestCase


class AcceptanceCriteriaTests(ApiTestCase):
    def test_all_six_acceptance_criteria_and_demo_scenario(self) -> None:
        # Unauthenticated public crisis endpoint (UX-1 / UX-2)
        public_refs = self.client.get("/referrals?lang=am")
        self.assertEqual(public_refs.status_code, 200)
        self.assertEqual(public_refs.json()["classification"], "GREEN")
        self.assertTrue(any(s["phone"] == "7711" for s in public_refs.json()["services"]))

        # AC-1 & AC-6: Verified member joins a circle and posts anonymously; no real name/phone appears
        fayda_id = "FAYDA-AC-DEMO-2026"
        session = self.register_fayda_member(fayda_id)
        member = session["member"]
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        circles = self.client.get("/circles", headers=headers).json()
        blackmail_circle = next(c for c in circles if c["slug"] == "blackmail-sextortion")
        self.client.post(f"/circles/{blackmail_circle['id']}/join", headers=headers)

        # AC-3 & Section 9 Demo Scenario: Amharic blackmail survivor disclosure publishes and triggers private crisis guidance
        amharic_blackmail = "በቴሌግራም ላይ የሚያውቀኝ ሰው የግል ፎቶዬን አትምታለሁ ገንዘብ ካልላክሽ ብሎ እያስፈራራኝ ነው። ምን ላድርግ?"
        crisis_resp = self.client.post(
            f"/circles/{blackmail_circle['id']}/posts",
            headers=headers,
            json={"body": amharic_blackmail},
        )
        self.assertEqual(crisis_resp.status_code, 200)
        crisis_data = crisis_resp.json()
        self.assertEqual(crisis_data["action"], "publish_with_private_crisis")
        self.assertEqual(crisis_data["post_status"], "published")
        self.assertIsNotNone(crisis_data["private_crisis_guidance"])
        self.assertIn("blackmail", crisis_data["private_crisis_guidance"]["detected_signals"])
        self.assertFalse(
            any(ref["category"] == "emergency" for ref in crisis_data["private_crisis_guidance"]["referrals"])
        )

        # Circle feed exposes post with handle only and NEVER exposes private crisis guidance or Fayda ID
        feed = self.client.get(f"/circles/{blackmail_circle['id']}/posts", headers=headers).json()
        self.assertEqual(len(feed), 1)
        self.assertEqual(feed[0]["author_handle"], member["handle"])
        self.assertNotIn("private_crisis_guidance", feed[0])
        self.assertNotIn(fayda_id, str(feed))

        # AC-2: Amharic threat/doxxing post is held and sent to moderator review queue with reason
        threat_text = "በግል አግኝተንሽ ካልተገናኘን ስልክሽን እና ቤትሽን ስለማውቅ መጥቼ እጎዳሻለሁ።"
        held_resp = self.client.post(
            f"/circles/{blackmail_circle['id']}/posts",
            headers=headers,
            json={"body": threat_text},
        )
        self.assertEqual(held_resp.status_code, 200)
        self.assertEqual(held_resp.json()["action"], "hold_review")
        self.assertEqual(held_resp.json()["post_status"], "held_review")

        mod_tok = self.staff_token("Mod-Selam", "demo-mod-pin")
        mod_headers = {"Authorization": f"Bearer {mod_tok}"}
        queue = self.client.get("/moderation/queue", headers=mod_headers).json()
        self.assertEqual(len(queue), 1)
        self.assertEqual(queue[0]["content"], threat_text)
        self.assertTrue(len(queue[0]["ai_reason"]) > 0)
        # FR-9.1: Queue exposes no author identity or handle
        self.assertNotIn("author_handle", queue[0])
        self.assertNotIn("author_id", queue[0])

        # AC-4: Moderator action is logged
        act_resp = self.client.post(
            f"/moderation/queue/{queue[0]['record_id']}/action",
            headers=mod_headers,
            json={"action": "remove", "notes": "Confirmed threat in Amharic"},
        )
        self.assertEqual(act_resp.status_code, 200)
        logs = self.client.get("/moderation/audit-logs", headers=mod_headers).json()
        self.assertTrue(any(l["action"] == "moderation_remove" and l["target_id"] == queue[0]["post_id"] for l in logs))

        # Helper opt-in handoff flow (FR-4.5, FR-4.6, FR-11.3)
        consult = self.client.post(
            "/consultations",
            headers=headers,
            json={
                "category": "blackmail",
                "preferred_language": "am",
                "shared_note": "Sharing only what I choose for legal options.",
                "opt_in_confirmed": True,
            },
        )
        self.assertEqual(consult.status_code, 201)
        helper_tok = self.staff_token("Helper-EWLA", "demo-helper-pin")
        h_queue = self.client.get(
            "/helpers/consultations",
            headers={"Authorization": f"Bearer {helper_tok}"},
        ).json()
        self.assertEqual(len(h_queue), 1)

        # AC-5: Member can delete her account and content
        del_resp = self.client.delete("/auth/me", headers=headers)
        self.assertEqual(del_resp.status_code, 204)
        self.assertEqual(self.client.get("/auth/me", headers=headers).status_code, 401)

