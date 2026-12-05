"""Question, reply, and poll behavior in joined circles."""

from __future__ import annotations

from tests.base_case import ApiTestCase


class PollPostTests(ApiTestCase):
    def test_poll_votes_are_private_unique_and_changeable(self) -> None:
        first = self.register_fayda_member("FAYDA-POLL-1001")
        second = self.register_fayda_member("FAYDA-POLL-1002")
        first_headers = {"Authorization": f"Bearer {first['access_token']}"}
        second_headers = {"Authorization": f"Bearer {second['access_token']}"}
        circle = self.client.get("/circles", headers=first_headers).json()[0]
        circle_id = circle["id"]
        self.client.post(f"/circles/{circle_id}/join", headers=first_headers)

        created = self.client.post(
            f"/circles/{circle_id}/posts",
            headers=first_headers,
            json={"kind": "poll", "body": "Which online safety step helped you most?", "poll_options": ["Change password", "Block account", "Ask a friend"]},
        )
        self.assertEqual(created.status_code, 200, created.text)
        post = created.json()["post"]
        self.assertEqual(post["kind"], "poll")
        self.assertEqual(post["poll_vote_counts"], [0, 0, 0])
        post_id = post["id"]

        denied = self.client.post(f"/posts/{post_id}/vote", headers=second_headers, json={"option_index": 1})
        self.assertEqual(denied.status_code, 403)
        self.client.post(f"/circles/{circle_id}/join", headers=second_headers)
        first_vote = self.client.post(f"/posts/{post_id}/vote", headers=first_headers, json={"option_index": 0})
        self.assertEqual(first_vote.status_code, 200, first_vote.text)
        self.assertEqual(first_vote.json()["my_poll_vote"], 0)
        self.assertEqual(first_vote.json()["poll_vote_counts"], [1, 0, 0])
        self.client.post(f"/posts/{post_id}/vote", headers=second_headers, json={"option_index": 1})
        changed = self.client.post(f"/posts/{post_id}/vote", headers=first_headers, json={"option_index": 1})
        self.assertEqual(changed.json()["poll_vote_counts"], [0, 2, 0])
        feed = self.client.get(f"/circles/{circle_id}/posts", headers=second_headers).json()
        self.assertEqual(feed[0]["my_poll_vote"], 1)
        self.assertNotIn("voters", str(feed))
        removed = self.client.delete(f"/posts/{post_id}/vote", headers=first_headers)
        self.assertEqual(removed.json()["poll_vote_counts"], [0, 1, 0])
        self.assertIsNone(removed.json()["my_poll_vote"])

    def test_question_reply_and_poll_option_privacy_warning(self) -> None:
        session = self.register_fayda_member("FAYDA-POLL-1003")
        headers = {"Authorization": f"Bearer {session['access_token']}"}
        circle_id = self.client.get("/circles", headers=headers).json()[0]["id"]
        self.client.post(f"/circles/{circle_id}/join", headers=headers)

        question = self.client.post(
            f"/circles/{circle_id}/posts", headers=headers,
            json={"kind": "question", "body": "How do you keep a record of unwanted messages?"},
        )
        self.assertEqual(question.status_code, 200, question.text)
        parent_id = question.json()["post"]["id"]
        reply = self.client.post(
            f"/circles/{circle_id}/posts", headers=headers,
            json={"body": "I save dates and screenshots in a private place.", "parent_post_id": parent_id},
        )
        self.assertEqual(reply.status_code, 200, reply.text)
        feed = self.client.get(f"/circles/{circle_id}/posts", headers=headers).json()
        parent = next(post for post in feed if post["id"] == parent_id)
        self.assertEqual(parent["kind"], "question")
        self.assertEqual(parent["reply_count"], 1)
        self.assertTrue(any(post["parent_post_id"] == parent_id for post in feed))

        pii_poll = self.client.post(
            f"/circles/{circle_id}/posts", headers=headers,
            json={"kind": "poll", "body": "Which option is best?", "poll_options": ["Call 0911000000", "Block the account"]},
        )
        self.assertEqual(pii_poll.status_code, 200, pii_poll.text)
        self.assertEqual(pii_poll.json()["action"], "warn_self_pii")
        self.assertIn("[PHONE]", pii_poll.json()["redacted_poll_options"][0])
        self.assertIsNone(pii_poll.json()["post"])

        invalid = self.client.post(
            f"/circles/{circle_id}/posts", headers=headers,
            json={"kind": "poll", "body": "Choose one", "poll_options": ["Same", "same"]},
        )
        self.assertEqual(invalid.status_code, 400)
