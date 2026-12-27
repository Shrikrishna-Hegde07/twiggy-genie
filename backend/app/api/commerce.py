"""Commerce REST API routes: restaurants, menus, cart, preview, and orders."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import User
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
