"""Shared bearer-token resolution for FastAPI REST routes and the /mcp server."""

from __future__ import annotations

from dataclasses import dataclass

from fastapi import Depends, Header
from sqlalchemy.orm import Session

from app.auth.security import decode_access_token
from app.core import AuthenticationError
from app.database import get_db
from app.models import User


@dataclass(frozen=True)
class AuthenticatedUser:
    """Immutable authenticated user context derived exclusively from a verified JWT."""

    id: str
    email: str
    full_name: str
    diet: str
    allergens: tuple[str, ...]
    city: str
    default_budget: int | None
    is_eval_user: bool


def to_authenticated_user(user: User) -> AuthenticatedUser:
    return AuthenticatedUser(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        diet=user.diet,
        allergens=tuple(user.allergens or ()),
        city=user.city,
        default_budget=user.default_budget,
        is_eval_user=bool(user.is_eval_user),
    )


def extract_bearer_token(authorization: str | None) -> str:
    if not authorization:
        raise AuthenticationError("Missing Authorization header.", code="MISSING_TOKEN")
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise AuthenticationError(
            "Authorization header must use Bearer <token> format.",
            code="INVALID_AUTH_HEADER",
        )
    return parts[1].strip()


def resolve_user_from_token(db: Session, token: str) -> User:
    payload = decode_access_token(token)
    user_id = payload["sub"]
    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise AuthenticationError("User account not found or inactive.", code="USER_NOT_FOUND")
    return user


def get_current_user(
    authorization: str | None = Header(default=None, alias="Authorization"),
    db: Session = Depends(get_db),
) -> User:
    token = extract_bearer_token(authorization)
    return resolve_user_from_token(db, token)
