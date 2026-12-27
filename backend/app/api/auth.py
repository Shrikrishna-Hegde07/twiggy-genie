"""Authentication, profile, address management, and POST /api/eval/token routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Header, Request, status
from sqlalchemy.orm import Session

from app.auth import check_eval_token_access, get_current_user
from app.database import get_db
from app.models import User
from app.schemas import (
    AddressCreateRequest,
    AddressOut,
    AuthTokenResponse,
    EvalTokenRequest,
    EvalTokenResponse,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    UserProfileOut,
)
from app.services import AuthService, serialize_user

router = APIRouter(prefix="/api", tags=["Auth & Profile"])


@router.post("/auth/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    user, token, exp = AuthService(db).register(payload)
    return AuthTokenResponse(token=token, expires_at=exp, user=serialize_user(user))  # type: ignore[arg-type]


@router.post("/auth/login", response_model=AuthTokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    user, token, exp = AuthService(db).login(payload)
    return AuthTokenResponse(token=token, expires_at=exp, user=serialize_user(user))  # type: ignore[arg-type]


@router.post("/eval/token", response_model=EvalTokenResponse)
def create_eval_token(
    payload: EvalTokenRequest,
    request: Request,
    x_eval_secret: str | None = Header(default=None, alias="X-Eval-Secret"),
    db: Session = Depends(get_db),
) -> EvalTokenResponse:
    """Create a fresh isolated evaluation user and return a valid bearer JWT for /mcp.

    Exact required hackathon contract:
      POST /api/eval/token
      Request:  { "diet": "veg"|"jain"|"eggetarian"|"nonveg", "allergens": [...], "city": "...", "budget": 500 }
      Response: { "token": "...", ... }
    """
    forwarded = request.headers.get("X-Forwarded-For", "")
    client_ip = forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else "unknown")
    check_eval_token_access(client_ip, x_eval_secret)
    user, token, exp = AuthService(db).create_eval_user_and_token(payload)
    return EvalTokenResponse(
        token=token,
        user_id=user.id,
        expires_at=exp,  # type: ignore[arg-type]
        profile=serialize_user(user),
    )


@router.get("/profile", response_model=UserProfileOut)
def get_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileOut:
    user = AuthService(db).get_profile(current_user.id)
    return serialize_user(user)


@router.put("/profile", response_model=UserProfileOut)
@router.patch("/profile", response_model=UserProfileOut)
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileOut:
    user = AuthService(db).update_profile(current_user.id, payload)
    return serialize_user(user)


@router.get("/profile/addresses", response_model=list[AddressOut])
def list_addresses(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AddressOut]:
    user = AuthService(db).get_profile(current_user.id)
    return [AddressOut.model_validate(a) for a in user.addresses]


@router.post("/profile/addresses", response_model=AddressOut, status_code=status.HTTP_201_CREATED)
def add_address(
    payload: AddressCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AddressOut:
    address = AuthService(db).add_address(current_user.id, payload)
    return AddressOut.model_validate(address)


@router.delete("/profile/addresses/{address_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_address(
    address_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    AuthService(db).delete_address(current_user.id, address_id)
