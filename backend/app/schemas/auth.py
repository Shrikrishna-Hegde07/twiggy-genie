"""Pydantic schemas for authentication, user profiles, addresses, and eval tokens."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.config import SUPPORTED_CITIES
from app.guardrails import normalize_allergen_list, normalize_diet

DietType = Literal["veg", "jain", "eggetarian", "nonveg"]


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    diet: str = "veg"
    allergens: list[str] = Field(default_factory=list)
    city: str = "Bengaluru"
    default_budget: int | None = Field(default=600, gt=0, le=50000)

    @field_validator("diet")
    @classmethod
    def _validate_diet(cls, v: str) -> str:
        return normalize_diet(v)

    @field_validator("allergens")
    @classmethod
    def _validate_allergens(cls, v: list[str]) -> list[str]:
        return normalize_allergen_list(v)

    @field_validator("city")
    @classmethod
    def _validate_city(cls, v: str) -> str:
        cleaned = v.strip()
        for city in SUPPORTED_CITIES:
            if city.lower() == cleaned.lower():
                return city
        raise ValueError(f"Unsupported city '{v}'. Supported: {', '.join(SUPPORTED_CITIES)}.")


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class EvalTokenRequest(BaseModel):
    """Exact evaluation-token contract: POST /api/eval/token."""

    diet: str = "veg"
    allergens: list[str] = Field(default_factory=list)
    city: str = "Bengaluru"
    budget: int | None = Field(default=None, gt=0, le=100000)

    @field_validator("diet")
    @classmethod
    def _validate_diet(cls, v: str) -> str:
        return normalize_diet(v)

    @field_validator("allergens")
    @classmethod
    def _validate_allergens(cls, v: list[str]) -> list[str]:
        return normalize_allergen_list(v)

    @field_validator("city")
    @classmethod
    def _validate_city(cls, v: str) -> str:
        cleaned = v.strip()
        for city in SUPPORTED_CITIES:
            if city.lower() == cleaned.lower():
                return city
        raise ValueError(f"Unsupported city '{v}'. Supported: {', '.join(SUPPORTED_CITIES)}.")


class AddressCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: str = Field(default="Home", min_length=1, max_length=60)
    line1: str = Field(min_length=3, max_length=255)
    area: str | None = Field(default=None, max_length=120)
    city: str
    pincode: str | None = Field(default=None, max_length=16)
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    is_default: bool = True

    @field_validator("city")
    @classmethod
    def _validate_city(cls, v: str) -> str:
        cleaned = v.strip()
        for city in SUPPORTED_CITIES:
            if city.lower() == cleaned.lower():
                return city
        raise ValueError(f"Unsupported city '{v}'. Supported: {', '.join(SUPPORTED_CITIES)}.")


class AddressOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    label: str
    line1: str
    area: str | None
    city: str
    pincode: str | None
    lat: float | None
    lng: float | None
    is_default: bool
    is_verified: bool
    created_at: datetime


class ProfileUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    diet: str | None = None
    allergens: list[str] | None = None
    city: str | None = None
    default_budget: int | None = Field(default=None, gt=0, le=100000)

    @field_validator("diet")
    @classmethod
    def _validate_diet(cls, v: str | None) -> str | None:
        return normalize_diet(v) if v is not None else None

    @field_validator("allergens")
    @classmethod
    def _validate_allergens(cls, v: list[str] | None) -> list[str] | None:
        return normalize_allergen_list(v) if v is not None else None

    @field_validator("city")
    @classmethod
    def _validate_city(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        for city in SUPPORTED_CITIES:
            if city.lower() == cleaned.lower():
                return city
        raise ValueError(f"Unsupported city '{v}'. Supported: {', '.join(SUPPORTED_CITIES)}.")


class UserProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    full_name: str
    diet: str
    allergens: list[str]
    city: str
    default_budget: int | None
    is_eval_user: bool
    addresses: list[AddressOut] = Field(default_factory=list)
    created_at: datetime


class AuthTokenResponse(BaseModel):
    token: str
    token_type: str = "bearer"
    expires_at: datetime
    user: UserProfileOut


class EvalTokenResponse(BaseModel):
    token: str
    token_type: str = "bearer"
    user_id: str
    expires_at: datetime
    profile: UserProfileOut
