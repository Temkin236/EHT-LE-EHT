"""Application settings loaded strictly from environment variables (SD-10)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[4]


def _unique_non_empty(items: List[str]) -> List[str]:
    seen: set[str] = set()
    result: List[str] = []
    for raw in items:
        for part in raw.split(","):
            val = part.strip()
            if val and val not in seen:
                seen.add(val)
                result.append(val)
    return result


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(REPO_ROOT / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    log_level: str = "info"

    database_url: str = "postgresql+psycopg://ehit:ehit@localhost:5432/ehit"

    jwt_secret: str = "dev-insecure-change-me"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 60
    refresh_token_days: int = 30
    cors_origins: str = "http://localhost:3000"

    encryption_key: str = ""
    id_hash_pepper: str = "dev-pepper"

    gemini_api_key: str = ""
    gemini_api_keys: str = ""
    gemini_model: str = ""
    gemini_tts_model: str = "gemini-3.8-flash-tts"
    moderation_model_name: str = "gemini-2.5-flash"
    moderation_threshold_high: float = 0.85
    moderation_threshold_review: float = 0.50
    gemini_timeout_seconds: float = 12.0

    groq_api_key: str = ""
    groq_api_key_2: str = ""
    groq_api_keys: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    groq_timeout_seconds: float = 10.0

    verification_provider: str = "stub"
    verification_mode: str = "sandbox"
    verification_api_key: str = ""
    verification_template_id: str = ""
    verification_webhook_secret: str = ""

    admin_bootstrap_token: str = ""

    k_anonymity_min_members: int = Field(default=10, ge=2)

    @property
    def cors_origin_list(self) -> List[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def gemini_key_list(self) -> List[str]:
        return _unique_non_empty([self.gemini_api_key, self.gemini_api_keys])

    @property
    def groq_key_list(self) -> List[str]:
        return _unique_non_empty([self.groq_api_key, self.groq_api_key_2, self.groq_api_keys])

    @property
    def effective_gemini_model(self) -> str:
        return self.moderation_model_name.strip() or self.gemini_model.strip() or "gemini-2.5-flash"


@lru_cache
def get_settings() -> Settings:
    return Settings()
