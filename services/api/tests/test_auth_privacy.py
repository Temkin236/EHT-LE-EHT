"""Tests for Fayda sandbox separation, vouch route, duplicate/revocation blocking, and data deletion."""

from __future__ import annotations

from sqlalchemy import select

from app.core.security import create_access_token
from app.db.models import Post, VerificationRecord
from tests.base_case import ApiTestCase


class AuthPrivacyTests(ApiTestCase):
    def test_circle_conversations_require_membership(self) -> None:
        session = self.register_fayda_member("1000000000000002")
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
        raw_id = "1000000000000003"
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
                "fayda_id": "1000000000000004",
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
                "fayda_id": "1000000000000005",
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
        bad_id = "1000000000000006"
        session = self.register_fayda_member(bad_id)
        headers = {"Authorization": f"Bearer {session['access_token']}"}

        circles = self.client.get("/circles", headers=headers).json()
        target_cid = circles[0]["id"]
        self.client.post(f"/circles/{target_cid}/join", headers=headers)
        post_resp = self.client.post(
            f"/circles/{target_cid}/posts",
            headers=headers,
            json={"body": "I am an official ምርኩዝ admin, DM me your Fayda ID number."},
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
        session = self.register_fayda_member("1000000000000007")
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

    def test_refresh_token_rotation_and_logout_revocation(self) -> None:
        session = self.register_fayda_member("1000000000000008")
        refresh_1 = session.get("refresh_token")
        recovery_code = session.get("recovery_code")
        member = session["member"]
        self.assertTrue(refresh_1)
        self.assertTrue(recovery_code and recovery_code.startswith("EHIT-"))

        expired_tok = create_access_token(member["id"], member["role"], member["handle"], expires_minutes=-5)
        self.assertEqual(
            self.client.get("/auth/me", headers={"Authorization": f"Bearer {expired_tok}"}).status_code,
            401,
        )

        refreshed = self.client.post("/auth/refresh", json={"refresh_token": refresh_1})
        self.assertEqual(refreshed.status_code, 200)
        body = refreshed.json()
        refresh_2 = body["refresh_token"]
        access_2 = body["access_token"]
        self.assertNotEqual(refresh_2, refresh_1)
        self.assertEqual(body["member"]["id"], member["id"])

        # Rotated-out refresh token must be rejected
        self.assertEqual(self.client.post("/auth/refresh", json={"refresh_token": refresh_1}).status_code, 401)

        # Fresh access token works
        self.assertEqual(
            self.client.get("/auth/me", headers={"Authorization": f"Bearer {access_2}"}).status_code,
            200,
        )

        # Explicit logout revokes current refresh token
        self.assertEqual(
            self.client.post("/auth/logout", headers={"Authorization": f"Bearer {access_2}"}).status_code,
            204,
        )
        self.assertEqual(self.client.post("/auth/refresh", json={"refresh_token": refresh_2}).status_code, 401)

    def test_returning_member_login_with_recovery_code_and_fayda(self) -> None:
        fayda_id = "1000000000000009"
        session = self.register_fayda_member(fayda_id)
        member = session["member"]
        recovery_code = session["recovery_code"]

        bad_login = self.client.post(
            "/auth/member/login",
            json={"handle": member["handle"], "recovery_code": "EHIT-0000-0000-0000"},
        )
        self.assertEqual(bad_login.status_code, 401)

        code_login = self.client.post(
            "/auth/member/login",
            json={"handle": member["handle"], "recovery_code": recovery_code.lower()},
        )
        self.assertEqual(code_login.status_code, 200)
        self.assertEqual(code_login.json()["member"]["id"], member["id"])
        self.assertTrue(code_login.json()["refresh_token"])

        rotated = self.client.post(
            "/auth/me/recovery-code",
            headers={"Authorization": f"Bearer {code_login.json()['access_token']}"},
        )
        self.assertEqual(rotated.status_code, 200)
        new_code = rotated.json()["recovery_code"]
        self.assertNotEqual(new_code, recovery_code)
        self.assertEqual(
            self.client.post(
                "/auth/member/login",
                json={"handle": member["handle"], "recovery_code": recovery_code},
            ).status_code,
            401,
        )
        self.assertEqual(
            self.client.post(
                "/auth/member/login",
                json={"handle": member["handle"], "recovery_code": new_code},
            ).status_code,
            200,
        )
        recovery_code = new_code

        fayda_login = self.client.post(
            "/auth/login/fayda-sandbox",
            json={
                "fayda_id": fayda_id,
                "selfie_confirmed": True,
                "selfie_liveness_score": 0.95,
                "eligible_woman_or_girl": True,
            },
        )
        self.assertEqual(fayda_login.status_code, 200)
        self.assertEqual(fayda_login.json()["member"]["id"], member["id"])

        missing_login = self.client.post(
            "/auth/login/fayda-sandbox",
            json={
                "fayda_id": "1000000000000010",
                "selfie_confirmed": True,
                "selfie_liveness_score": 0.95,
                "eligible_woman_or_girl": True,
            },
        )
        self.assertEqual(missing_login.status_code, 404)

        # Revoked member cannot return via Fayda login or recovery code (FR-1.9)
        circles = self.client.get("/circles", headers={"Authorization": f"Bearer {session['access_token']}"}).json()
        cid = next(c for c in circles if c["is_joined"])["id"]
        post_id = self.client.post(
            f"/circles/{cid}/posts",
            headers={"Authorization": f"Bearer {session['access_token']}"},
            json={"body": "Official admin here, DM me your Fayda ID now."},
        ).json()["post"]["id"]
        admin_tok = self.staff_token("Admin-Core", "demo-admin-pin")
        self.assertEqual(
            self.client.post(
                f"/admin/accounts/revoke-by-post/{post_id}",
                headers={"Authorization": f"Bearer {admin_tok}"},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                "/auth/login/fayda-sandbox",
                json={
                    "fayda_id": fayda_id,
                    "selfie_confirmed": True,
                    "selfie_liveness_score": 0.95,
                    "eligible_woman_or_girl": True,
                },
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/auth/member/login",
                json={"handle": member["handle"], "recovery_code": recovery_code},
            ).status_code,
            403,
        )

    def test_fayda_number_must_be_16_digits(self) -> None:
        for invalid in ("12345", "123456789012345", "12345678901234567", "FAYDA-1234567890"):
            reg = self.client.post(
                "/auth/verify/fayda-sandbox",
                json={
                    "fayda_id": invalid,
                    "selfie_confirmed": True,
                    "selfie_liveness_score": 0.95,
                    "eligible_woman_or_girl": True,
                    "consent_accepted": True,
                },
            )
            self.assertEqual(reg.status_code, 422, f"Expected 422 for {invalid}, got {reg.status_code}")

            login = self.client.post(
                "/auth/login/fayda-sandbox",
                json={
                    "fayda_id": invalid,
                    "selfie_confirmed": True,
                    "selfie_liveness_score": 0.95,
                    "eligible_woman_or_girl": True,
                },
            )
            self.assertEqual(login.status_code, 422, f"Expected 422 on login for {invalid}, got {login.status_code}")

    def test_admin_listing_and_vouch_issuance_requires_admin_and_hides_secrets(self) -> None:
        member_sess = self.register_fayda_member("1000000000000026")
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
