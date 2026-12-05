"""Ehit Le Ehit FastAPI application entry point."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.db.session import SessionLocal, init_db_and_seed
from app.routers import admin, analytics, auth, circles, companion, evidence, helpers, moderation, referrals


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    try:
        with SessionLocal() as db:
            init_db_and_seed(db, seed_demo_analytics=(settings.app_env != "production"))
    except Exception:
        # Allows importing app or running isolated tests with custom SessionLocal overrides
        pass
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Ehit Le Ehit API", version="0.1.0", lifespan=lifespan)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health")
    def health() -> dict:
        return {
            "status": "ok",
            "verification_mode": settings.verification_mode,
            "moderation_model": settings.effective_gemini_model,
            "gemini_configured": bool(settings.gemini_key_list),
            "gemini_key_count": len(settings.gemini_key_list),
            "groq_configured": bool(settings.groq_key_list),
            "groq_key_count": len(settings.groq_key_list),
        }

    app.include_router(auth.router)
    app.include_router(circles.router)
    app.include_router(moderation.router)
    app.include_router(referrals.router)
    app.include_router(companion.router)
    app.include_router(evidence.router)
    app.include_router(helpers.router)
    app.include_router(analytics.router)
    app.include_router(admin.router)
    return app


app = create_app()
