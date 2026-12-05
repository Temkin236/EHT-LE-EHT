"""Ehit Le Ehit FastAPI application entry point."""

from __future__ import annotations

from contextlib import asynccontextmanager
import logging

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import SessionLocal, get_db, init_db_and_seed
from app.routers import admin, analytics, auth, circles, companion, evidence, helpers, moderation, referrals

logger = logging.getLogger("ehit.api")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    try:
        with SessionLocal() as db:
            init_db_and_seed(db, seed_demo_analytics=(settings.app_env != "production"))
    except Exception as exc:
        # Allows importing app or running isolated tests with custom SessionLocal overrides,
        # while logging real startup DB errors instead of failing silently.
        logger.warning("Startup DB init skipped or failed: %s", exc)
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

    # Register FastAPI exception handlers inside CORSMiddleware so 500/503 responses
    # return structured JSON with CORS headers instead of opaque browser network errors.
    @app.exception_handler(SQLAlchemyError)
    async def sqlalchemy_exception_handler(_request: Request, exc: SQLAlchemyError) -> JSONResponse:
        logger.exception("Database error while handling request: %s", exc)
        return JSONResponse(
            status_code=503,
            content={"detail": "Database service error. Check database connection and schema migrations."},
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server error: %s", exc)
        return JSONResponse(
            status_code=500,
            content={"detail": "An unexpected server error occurred. Please try again."},
        )

    @app.get("/health")
    def health(db: Session = Depends(get_db)) -> dict:
        db_ok = False
        try:
            db.execute(text("SELECT 1"))
            db_ok = True
        except Exception:
            db_ok = False
        return {
            "status": "ok" if db_ok else "degraded",
            "database_ok": db_ok,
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
