"""Commerce REST API routes: restaurants, menus, cart, preview, and orders."""

from __future__ import annotations

from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy.orm import Session

import uuid
from pathlib import Path

from app.auth import get_current_user
from app.core import GuardrailViolationError, NotFoundError
from app.database import get_db
from app.models import Restaurant, User
from app.schemas import (
    CancelOrderRequest,
    CartAddItemRequest,
    CartOut,
    CartUpdateItemRequest,
    MenuResponseOut,
    OrderOut,
    OrderPreviewOut,
    OrderPreviewRequest,
    PlaceOrderRequest,
    RestaurantSummaryOut,
)
from app.services import CartService, CatalogService, OrderService

router = APIRouter(prefix="/api", tags=["Commerce"])


@router.get("/restaurants", response_model=list[RestaurantSummaryOut])
def search_restaurants(
    query: str | None = Query(default=None),
    city: str | None = Query(default=None),
    cuisine: str | None = Query(default=None),
    only_open: bool = Query(default=False),
    min_rating: float | None = Query(default=None, ge=0.0, le=5.0),
    max_price_band: int | None = Query(default=None, ge=1, le=4),
    max_budget: int | None = Query(default=None, gt=0),
    max_eta_minutes: int | None = Query(default=None, gt=0),
    respect_user_constraints: bool = Query(default=False),
    limit: int = Query(default=20, ge=1, le=120),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[RestaurantSummaryOut]:
    _city, results = CatalogService(db).search_restaurants(
        current_user,
        city=city,
        cuisine=cuisine,
        query=query,
        only_open=only_open,
        min_rating=min_rating,
        max_price_band=max_price_band,
        max_budget=max_budget,
        max_eta_minutes=max_eta_minutes,
        respect_user_constraints=respect_user_constraints,
        limit=limit,
    )
    return results


@router.get("/restaurants/{restaurant_id}", response_model=RestaurantSummaryOut)
def get_restaurant(
    restaurant_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RestaurantSummaryOut:
    return CatalogService(db).get_restaurant(current_user, restaurant_id)


_UPLOAD_DIR = Path(__file__).resolve().parents[2] / "uploads" / "restaurants"
_ALLOWED_IMAGE_MIMES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
_MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB


def _validate_image_magic(content: bytes, mime: str) -> bool:
    if mime == "image/jpeg":
        return content[:3] == b"\xff\xd8\xff"
    if mime == "image/png":
        return content[:8] == b"\x89PNG\r\n\x1a\n"
    if mime == "image/webp":
        return content[:4] == b"RIFF" and content[8:12] == b"WEBP"
    return False


@router.post("/restaurants/{restaurant_id}/image", response_model=RestaurantSummaryOut)
async def upload_restaurant_image(
    restaurant_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RestaurantSummaryOut:
    """Optional authenticated restaurant image upload (validates type, magic bytes, size <= 5MB)."""
    rid = restaurant_id.strip().upper()
    restaurant = db.get(Restaurant, rid)
    if restaurant is None:
        raise NotFoundError(f"Restaurant '{rid}' not found.", code="RESTAURANT_NOT_FOUND")

    mime = (file.content_type or "").lower()
    if mime not in _ALLOWED_IMAGE_MIMES:
        raise GuardrailViolationError(
            "INVALID_IMAGE_TYPE",
            "Only JPEG, PNG, and WebP images are permitted.",
        )
    content = await file.read()
    if not content or len(content) > _MAX_UPLOAD_BYTES:
        raise GuardrailViolationError(
            "INVALID_IMAGE_SIZE",
            "Image file must be non-empty and at most 5 MB.",
        )
    if not _validate_image_magic(content, mime):
        raise GuardrailViolationError(
            "INVALID_IMAGE_CONTENT",
            "File content does not match the declared image format.",
        )

    _UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    safe_name = f"{rid}_{uuid.uuid4().hex[:12]}{_ALLOWED_IMAGE_MIMES[mime]}"
    target = _UPLOAD_DIR / safe_name
    target.write_bytes(content)

    restaurant.image_url = f"/uploads/restaurants/{safe_name}"
    restaurant.image_source = "owner_upload"
    restaurant.image_attribution = f"Uploaded by authenticated account {current_user.email}"
    db.commit()
    return CatalogService(db).get_restaurant(current_user, rid)


@router.get("/restaurants/{restaurant_id}/menu", response_model=MenuResponseOut)
def get_menu(
    restaurant_id: str,
    query: str | None = Query(default=None),
    min_price: int | None = Query(default=None, ge=0),
    max_price: int | None = Query(default=None, gt=0),
    veg_type: str | None = Query(default=None, pattern="^(veg|egg|nonveg)$"),
    jain_only: bool = Query(default=False),
    min_spice: int | None = Query(default=None, ge=0, le=5),
    max_spice: int | None = Query(default=None, ge=0, le=5),
    exclude_allergens: str | None = Query(default=None, description="Comma-separated allergens to exclude"),
    only_compatible: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MenuResponseOut:
    excluded = [a.strip() for a in exclude_allergens.split(",") if a.strip()] if exclude_allergens else []
    return CatalogService(db).get_menu(
        current_user,
        restaurant_id,
        query=query,
        min_price=min_price,
        max_price=max_price,
        veg_type=veg_type,
        jain_only=jain_only,
        min_spice=min_spice,
        max_spice=max_spice,
        exclude_allergens=excluded,
        only_compatible=only_compatible,
    )


@router.get("/cart", response_model=CartOut)
def view_cart(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CartOut:
    return CartService(db).view_cart(current_user)


@router.post("/cart/items", response_model=CartOut)
def add_cart_item(
    payload: CartAddItemRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CartOut:
    _msg, cart = CartService(db).add_or_update_item(
        current_user,
        dish_id=payload.dish_id,
        quantity=payload.quantity,
        mode=payload.mode,
        replace_dish_id=payload.replace_dish_id,
    )
    return cart


@router.patch("/cart/items/{dish_id}", response_model=CartOut)
def update_cart_item(
    dish_id: str,
    payload: CartUpdateItemRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CartOut:
    _msg, cart = CartService(db).add_or_update_item(
        current_user,
        dish_id=dish_id,
        quantity=payload.quantity,
        mode="set",
    )
    return cart


@router.delete("/cart/items/{dish_id}", response_model=CartOut)
def remove_cart_item(
    dish_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CartOut:
    _msg, cart = CartService(db).remove_item(current_user, dish_id)
    return cart


@router.delete("/cart", response_model=CartOut)
def clear_cart(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CartOut:
    return CartService(db).clear_cart(current_user)


@router.post("/orders/preview", response_model=OrderPreviewOut)
def preview_order(
    payload: OrderPreviewRequest = OrderPreviewRequest(),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderPreviewOut:
    return CartService(db).preview_order(current_user, requested_budget=payload.budget)


@router.post("/orders", response_model=OrderOut, status_code=201)
def place_order(
    payload: PlaceOrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderOut:
    return OrderService(db).place_order(
        current_user,
        confirmation_id=payload.confirmation_id,
        high_value_confirmed=payload.high_value_confirmed,
        budget_override_confirmed=payload.budget_override_confirmed,
    )


@router.get("/orders", response_model=list[OrderOut])
def list_orders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[OrderOut]:
    return OrderService(db).track_orders(current_user)


@router.get("/orders/{order_id}", response_model=OrderOut)
def track_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderOut:
    return OrderService(db).track_orders(current_user, order_id)[0]


@router.post("/orders/{order_id}/cancel", response_model=OrderOut)
def cancel_order(
    order_id: str,
    payload: CancelOrderRequest = CancelOrderRequest(),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderOut:
    return OrderService(db).cancel_order(current_user, order_id, reason=payload.reason)
