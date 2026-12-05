"""Security helpers: HMAC identity hashing, field encryption, JWTs, Argon2, and handle generation."""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from cryptography.fernet import Fernet
from jose import JWTError, jwt
from passlib.context import CryptContext

from app.core.config import get_settings

_pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")

_HANDLE_PREFIXES = (
    "Adey",
    "Zambaba",
    "Tena",
    "Enkoy",
    "Kelele",
    "Lomi",
    "Weyra",
    "Birhan",
    "Tsedey",
    "Fikir",
    "Selam",
    "Tesfa",
)


def generate_random_handle() -> str:
    """Return a neutral, non-identifying random handle (FR-1.3)."""
    prefix = secrets.choice(_HANDLE_PREFIXES)
    suffix = secrets.randbelow(9000) + 1000
    return f"{prefix}-{suffix}"


def generate_recovery_code() -> str:
    """Return a high-entropy one-time recovery code for anonymous returning login."""
    parts = [secrets.token_hex(2).upper() for _ in range(3)]
    return f"EHIT-{'-'.join(parts)}"


def hash_identity(raw_identifier: str, pepper: Optional[str] = None) -> str:
    """Irreversible HMAC-SHA256 hash used solely for duplicate/blocklist checks (FR-1.4)."""
    secret_pepper = (pepper or get_settings().id_hash_pepper).encode("utf-8")
    normalized = raw_identifier.strip().upper().encode("utf-8")
    return hmac.new(secret_pepper, normalized, hashlib.sha256).hexdigest()


def hash_daily_analytics_bucket(member_id: str, day_iso: str) -> str:
    """One-way daily bucket hash for k-anonymity distinct counts without storing member IDs."""
    secret_pepper = get_settings().id_hash_pepper.encode("utf-8")
    payload = f"{day_iso}:{member_id}".encode("utf-8")
    return hmac.new(secret_pepper, payload, hashlib.sha256).hexdigest()


def _get_fernet() -> Fernet:
    key_material = get_settings().encryption_key or get_settings().jwt_secret
    digest = hashlib.sha256(key_material.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_token(plaintext: str) -> str:
    """Encrypt an internal revocation/link token at rest (never exposed to API responses)."""
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_token(ciphertext: str) -> str:
    return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")


def hash_secret(secret: str) -> str:
    return _pwd_context.hash(secret)


def verify_secret(secret: str, secret_hash: str) -> bool:
    return _pwd_context.verify(secret, secret_hash)


def hash_refresh_token(raw_token: str) -> str:
    """Return a deterministic HMAC-SHA256 digest of an opaque refresh token."""
    return hash_identity(f"refresh:{raw_token}")


def issue_refresh_token(days: Optional[int] = None) -> tuple[str, str, datetime]:
    """Mint an opaque refresh token, its hashed digest for DB storage, and UTC expiry."""
    settings = get_settings()
    ttl_days = days or settings.refresh_token_days
    raw_token = secrets.token_urlsafe(48)
    expires_at = datetime.now(timezone.utc) + timedelta(days=ttl_days)
    return raw_token, hash_refresh_token(raw_token), expires_at


def create_access_token(
    subject_id: str,
    role: str,
    handle: str,
    expires_minutes: Optional[int] = None,
) -> str:
    settings = get_settings()
    ttl = expires_minutes or settings.access_token_minutes
    expire = datetime.now(timezone.utc) + timedelta(minutes=ttl)
    payload: Dict[str, Any] = {
        "sub": subject_id,
        "role": role,
        "handle": handle,
        "exp": expire,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    settings = get_settings()
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except JWTError:
        return None

