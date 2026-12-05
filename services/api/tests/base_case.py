"""Shared test harness using an isolated in-memory/temp SQLite database per TestCase."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

API_DIR = Path(__file__).resolve().parents[1]
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import get_settings
from app.core.rate_limit import posting_limiter, registration_limiter
from app.db.session import get_db, init_db_and_seed
from app.main import create_app
from app.services.llm_client import reset_failover_state

_LLM_ENV_KEYS = ("GEMINI_API_KEY", "GEMINI_API_KEYS", "GROQ_API_KEY", "GROQ_API_KEY_2", "GROQ_API_KEYS")


class ApiTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        db_path = Path(self._tmpdir.name) / "test.db"
        self._prev_db_url = os.environ.get("DATABASE_URL")
        self._prev_llm_env = {k: os.environ.get(k) for k in _LLM_ENV_KEYS}
        self._prev_admin = os.environ.get("ADMIN_BOOTSTRAP_TOKEN")
        os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
        for k in _LLM_ENV_KEYS:
            os.environ[k] = ""
        os.environ["ADMIN_BOOTSTRAP_TOKEN"] = "demo-admin-pin"
        get_settings.cache_clear()
        reset_failover_state()
        registration_limiter.reset()
        posting_limiter.reset()

        self.engine = create_engine(
            os.environ["DATABASE_URL"],
            connect_args={"check_same_thread": False},
        )
        self.TestingSession = sessionmaker(
            bind=self.engine,
            autocommit=False,
            autoflush=False,
            expire_on_commit=False,
        )
        with self.TestingSession() as db:
            init_db_and_seed(db, seed_demo_analytics=False)

        self.app = create_app()

        def _override_get_db():
            db = self.TestingSession()
            try:
                yield db
            finally:
                db.close()

        self.app.dependency_overrides[get_db] = _override_get_db
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self.app.dependency_overrides.clear()
        self.engine.dispose()
        self._tmpdir.cleanup()
        if self._prev_db_url is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = self._prev_db_url
        for k, prev in self._prev_llm_env.items():
            if prev is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = prev
        if self._prev_admin is None:
            os.environ.pop("ADMIN_BOOTSTRAP_TOKEN", None)
        else:
            os.environ["ADMIN_BOOTSTRAP_TOKEN"] = self._prev_admin
        get_settings.cache_clear()
        reset_failover_state()

    def register_fayda_member(
        self,
        fayda_id: str = "1000000000000001",
        *,
        preferred_language: str = "am",
        region_band: str = "addis_ababa",
    ) -> dict:
        resp = self.client.post(
            "/auth/verify/fayda-sandbox",
            json={
                "fayda_id": fayda_id,
                "selfie_confirmed": True,
                "selfie_liveness_score": 0.96,
                "eligible_woman_or_girl": True,
                "preferred_language": preferred_language,
                "region_band": region_band,
                "consent_accepted": True,
            },
        )
        self.assertEqual(resp.status_code, 200, resp.text)
        return resp.json()

    def staff_token(self, handle: str, secret: str) -> str:
        resp = self.client.post("/auth/staff/login", json={"handle": handle, "secret": secret})
        self.assertEqual(resp.status_code, 200, resp.text)
        return resp.json()["access_token"]
