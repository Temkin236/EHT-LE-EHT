"""Tests for Fayda sandbox separation, vouch route, duplicate/revocation blocking, and data deletion."""

from __future__ import annotations

from sqlalchemy import select

from app.db.models import Post, VerificationRecord
from tests.base_case import ApiTestCase


class AuthPrivacyTests(ApiTestCase):
    def test_circle_conversations_require_membership(self) -> None:
        session = self.register_fayda_member("FAYDA-PRIVATE-CIRCLE")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        circles = self.client.get("/circles", headers=headers).json()
        unjoined = next(c for c in circles if not c["is_joined"])
        path = f"/circles/{unjoined['id']}/posts"

        self.assertEqual(self.client.get(path, headers=headers).status_code, 403)
        self.assertEqual(
            self.client.post(f"/circles/{unjoined['id']}/join", headers=headers).status_code,
            200,
        )
        self.assertEqual(self.client.get(path, headers=headers).status_code, 200)

    def test_fayda_registration_discards_raw_id_and_blocks_duplicates(self) -> None:
        raw_id = "FAYDA-99887766"
        session = self.register_fayda_member(raw_id)
        member = session["member"]
        self.assertNotIn(raw_id, str(session))
        self.assertNotIn("phone", member)
        self.assertNotIn("real_name", member)

        # Duplicate Fayda ID must be rejected (FR-1.4)
        dup = self.client.post(
            "/auth/verify/fayda-sandbox",
            json={
                "fayda_id": raw_id,
                "selfie_confirmed": True,
                "selfie_liveness_score": 0.95,
                "eligible_woman_or_girl": True,
                "preferred_language": "am",
                "consent_accepted": True,
            },
        )
        self.assertEqual(dup.status_code, 409)

        # Verify raw ID never appears anywhere in verification_records
        with self.TestingSession() as db:
            records = db.scalars(select(VerificationRecord)).all()
            self.assertEqual(len(records), 1)
            self.assertNotEqual(records[0].id_hash, raw_id)
            self.assertEqual(len(records[0].id_hash), 64)

    def test_ineligible_and_missing_selfie_rejected(self) -> None:
        no_selfie = self.client.post(
            "/auth/verify/fayda-sandbox",
            json={
                "fayda_id": "FAYDA-NOSELFIE",
                "selfie_confirmed": False,
                "selfie_liveness_score": 0.2,
                "eligible_woman_or_girl": True,
                "consent_accepted": True,
            },
        )
        self.assertEqual(no_selfie.status_code, 403)

        ineligible = self.client.post(
            "/auth/verify/fayda-sandbox",
            json={
                "fayda_id": "FAYDA-MALE",
                "selfie_confirmed": True,
                "selfie_liveness_score": 0.95,
                "eligible_woman_or_girl": False,
                "consent_accepted": True,
            },
        )
        self.assertEqual(ineligible.status_code, 403)

    def test_partner_vouch_route_single_use(self) -> None:
        r1 = self.client.post(
            "/auth/verify/vouch",
            json={"vouch_code": "EHIT-VOUCH-2026", "preferred_language": "om", "consent_accepted": True},
        )
        self.assertEqual(r1.status_code, 200, r1.text)
        self.assertEqual(r1.json()["member"]["preferred_language"], "om")

        r2 = self.client.post(
            "/auth/verify/vouch",
            json={"vouch_code": "EHIT-VOUCH-2026", "preferred_language": "om", "consent_accepted": True},
        )
        self.assertEqual(r2.status_code, 400)

    def test_infiltrator_revocation_blocks_reregistration_without_exposing_identity(self) -> None:
        bad_id = "FAYDA-INFILTRATOR-1"
        session = self.register_fayda_member(bad_id)
        headers = {"Authorization": f"Bearer {session['access_token']}"}

        circles = self.client.get("/circles", headers=headers).json()
        target_cid = circles[0]["id"]
        self.client.post(f"/circles/{target_cid}/join", headers=headers)
        post_resp = self.client.post(
            f"/circles/{target_cid}/posts",
            headers=headers,
            json={"body": "I am an official Ehit Le Ehit admin, DM me your Fayda ID number."},
        )
        self.assertEqual(post_resp.status_code, 200)
        post_id = post_resp.json()["post"]["id"]

        admin_tok = self.staff_token("Admin-Core", "demo-admin-pin")
        rev_resp = self.client.post(
            f"/admin/accounts/revoke-by-post/{post_id}",
            headers={"Authorization": f"Bearer {admin_tok}"},
        )
        self.assertEqual(rev_resp.status_code, 200)
        self.assertTrue(rev_resp.json()["hash_blocked"])
        self.assertNotIn("id_hash", rev_resp.json())
        self.assertNotIn(bad_id, rev_resp.text)

        # Revoked ID cannot register again (FR-1.9)
        retry = self.client.post(
            "/auth/verify/fayda-sandbox",
            json={
                "fayda_id": bad_id,
                "selfie_confirmed": True,
                "selfie_liveness_score": 0.99,
                "eligible_woman_or_girl": True,
                "consent_accepted": True,
            },
        )
        self.assertEqual(retry.status_code, 403)

    def test_account_and_content_deletion_ac5(self) -> None:
        session = self.register_fayda_member("FAYDA-DELETE-1")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        circles = self.client.get("/circles", headers=headers).json()
        general = next(c for c in circles if c["slug"] == "general-support")

        post_resp = self.client.post(
            f"/circles/{general['id']}/posts",
            headers=headers,
            json={"body": "Thank you sisters for supporting each other safely."},
        )
        self.assertEqual(post_resp.status_code, 200)
        post_id = post_resp.json()["post"]["id"]

        del_resp = self.client.delete("/auth/me", headers=headers)
        self.assertEqual(del_resp.status_code, 204)

        with self.TestingSession() as db:
            self.assertIsNone(db.get(Post, post_id))
        self.assertEqual(self.client.get("/auth/me", headers=headers).status_code, 401)

    def test_admin_listing_and_vouch_issuance_requires_admin_and_hides_secrets(self) -> None:
        member_sess = self.register_fayda_member("FAYDA-NOT-ADMIN")
        member_headers = {"Authorization": f"Bearer {member_sess['access_token']}"}
        self.assertEqual(self.client.get("/admin/helpers", headers=member_headers).status_code, 403)
        self.assertEqual(self.client.get("/admin/vouch-tokens", headers=member_headers).status_code, 403)

        admin_tok = self.staff_token("Admin-Core", "demo-admin-pin")
        admin_headers = {"Authorization": f"Bearer {admin_tok}"}

        issued = self.client.post(
            "/admin/vouch-tokens",
            headers=admin_headers,
            json={"organization_name": "EWLA Partner Network"},
        )
        self.assertEqual(issued.status_code, 201, issued.text)
        code = issued.json()["code"]

        helpers_res = self.client.get("/admin/helpers", headers=admin_headers)
        self.assertEqual(helpers_res.status_code, 200)
        self.assertTrue(any(h["handle"] == "Helper-EWLA" for h in helpers_res.json()))
        self.assertNotIn("secret_hash", str(helpers_res.json()))

        tokens_res = self.client.get("/admin/vouch-tokens", headers=admin_headers)
        self.assertEqual(tokens_res.status_code, 200)
        self.assertTrue(len(tokens_res.json()) >= 1)
        self.assertNotIn("token_hash", str(tokens_res.json()))
        self.assertNotIn(code, str(tokens_res.json()))
