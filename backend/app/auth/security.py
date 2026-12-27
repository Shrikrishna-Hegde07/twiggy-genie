"""Password hashing (Argon2id) and JWT token helpers."""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from pwdlib import PasswordHash

from app.config import get_settings
from app.core import AuthenticationError

_password_hasher = PasswordHash.recommended()


def hash_password(password: str) -> str:
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _password_hasher.verify(password, password_hash)
    except Exception:
        return False


def create_access_token(
    user_id: str,
    expires_minutes: int | None = None,
    extra_claims: dict[str, Any] | None = None,
) -> tuple[str, datetime]:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    ttl = expires_minutes if expires_minutes is not None else settings.jwt_access_token_expire_minutes
    exp = now + timedelta(minutes=ttl)
    payload: dict[str, Any] = {
        "sub": user_id,
        "typ": "access",
        "jti": secrets.token_hex(12),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    if extra_claims:
        payload.update(extra_claims)
    token = jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)
    return token, exp


def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    if not token or not token.strip():
        raise AuthenticationError("Missing bearer token.", code="MISSING_TOKEN")
    try:
        payload = jwt.decode(
            token.strip(),
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "exp", "typ"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise AuthenticationError("Access token has expired.", code="TOKEN_EXPIRED") from exc
    except jwt.InvalidTokenError as exc:
        raise AuthenticationError("Invalid access token.", code="INVALID_TOKEN") from exc

    if payload.get("typ") != "access":
        raise AuthenticationError("Invalid token type.", code="INVALID_TOKEN_TYPE")
    if not payload.get("sub") or not isinstance(payload.get("sub"), str):
        raise AuthenticationError("Invalid token subject.", code="INVALID_TOKEN")
    return payload
