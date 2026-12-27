"""Authentication, profile, address, and evaluation-user domain service."""

from __future__ import annotations

import secrets
import uuid

from sqlalchemy import update
from sqlalchemy.orm import Session

from app.auth import create_access_token, hash_password, verify_password
from app.config import get_settings
from app.core import AuthenticationError, ConflictError, NotFoundError
from app.models import Address, Cart, User
from app.repositories import UserRepository
from app.schemas import (
    AddressCreateRequest,
    AddressOut,
    EvalTokenRequest,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    UserProfileOut,
)


def serialize_user(user: User) -> UserProfileOut:
    return UserProfileOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        diet=user.diet,
        allergens=list(user.allergens or []),
        city=user.city,
        default_budget=user.default_budget,
        is_eval_user=bool(user.is_eval_user),
        addresses=[AddressOut.model_validate(a) for a in (user.addresses or [])],
        created_at=user.created_at,
    )


class AuthService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.users = UserRepository(db)

    def register(self, payload: RegisterRequest) -> tuple[User, str, object]:
        existing = self.users.get_by_email(payload.email)
        if existing is not None:
            raise ConflictError("EMAIL_EXISTS", "An account with this email already exists.")

        user = User(
            id=str(uuid.uuid4()),
            email=payload.email.strip().lower(),
            full_name=payload.full_name.strip(),
            password_hash=hash_password(payload.password),
            diet=payload.diet,
            allergens=payload.allergens,
            city=payload.city,
            default_budget=payload.default_budget,
            is_eval_user=False,
            is_active=True,
        )
        self.db.add(user)
        self.db.flush()
        self.db.add(Cart(user_id=user.id, version=1))
        self.db.commit()
        user = self.users.get_by_id(user.id)
        assert user is not None
        token, exp = create_access_token(user.id)
        return user, token, exp

    def login(self, payload: LoginRequest) -> tuple[User, str, object]:
        user = self.users.get_by_email(payload.email)
        if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
            raise AuthenticationError("Invalid email or password.", code="INVALID_CREDENTIALS")
        token, exp = create_access_token(user.id)
        return user, token, exp

    def create_eval_user_and_token(self, payload: EvalTokenRequest) -> tuple[User, str, object]:
        settings = get_settings()
        uid = str(uuid.uuid4())
        user = User(
            id=uid,
            email=f"eval+{uid[:12]}@twiggy-genie.local",
            full_name=f"Eval User ({payload.diet}, {payload.city})",
            password_hash=hash_password(secrets.token_urlsafe(24)),
            diet=payload.diet,
            allergens=payload.allergens,
            city=payload.city,
            default_budget=payload.budget,
            is_eval_user=True,
            is_active=True,
        )
        self.db.add(user)
        self.db.flush()
        self.db.add(Cart(user_id=user.id, version=1))
        self.db.commit()
        loaded = self.users.get_by_id(user.id)
        assert loaded is not None
        token, exp = create_access_token(
            loaded.id,
            expires_minutes=settings.eval_token_expire_minutes,
            extra_claims={"eval": True},
        )
        return loaded, token, exp

    def get_profile(self, user_id: str) -> User:
        user = self.users.get_by_id(user_id)
        if user is None:
            raise NotFoundError("User profile not found.")
        return user

    def update_profile(self, user_id: str, payload: ProfileUpdateRequest) -> User:
        user = self.users.get_by_id(user_id)
        if user is None:
            raise NotFoundError("User profile not found.")
        if payload.full_name is not None:
            user.full_name = payload.full_name.strip()
        if payload.diet is not None:
            user.diet = payload.diet
        if payload.allergens is not None:
            user.allergens = payload.allergens
        if payload.city is not None:
            user.city = payload.city
        if payload.default_budget is not None:
            user.default_budget = payload.default_budget
        self.db.commit()
        refreshed = self.users.get_by_id(user_id)
        assert refreshed is not None
        return refreshed

    def add_address(self, user_id: str, payload: AddressCreateRequest) -> Address:
        user = self.users.get_by_id(user_id)
        if user is None:
            raise NotFoundError("User not found.")
        if payload.is_default or not user.addresses:
            self.db.execute(
                update(Address).where(Address.user_id == user_id).values(is_default=False)
            )
            is_default = True
        else:
            is_default = False

        # Never falsely claim arbitrary street addresses were geocoded/verified.
        has_coords = payload.lat is not None and payload.lng is not None
        address = Address(
            id=str(uuid.uuid4()),
            user_id=user_id,
            label=payload.label.strip(),
            line1=payload.line1.strip(),
            area=payload.area.strip() if payload.area else None,
            city=payload.city,
            pincode=payload.pincode.strip() if payload.pincode else None,
            lat=payload.lat if has_coords else None,
            lng=payload.lng if has_coords else None,
            is_default=is_default,
            is_verified=False,
        )
        self.db.add(address)
        self.db.commit()
        self.db.refresh(address)
        return address

    def delete_address(self, user_id: str, address_id: str) -> None:
        address = self.users.get_address_owned(user_id, address_id)
        if address is None:
            raise NotFoundError("Address not found.", code="ADDRESS_NOT_FOUND")
        self.db.delete(address)
        self.db.commit()
