"""Pydantic schemas for restaurants, dishes, ETA, carts, confirmations, and orders."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class ETABreakdownOut(BaseModel):
    distance_km: float
    prep_minutes: int
    travel_minutes: int
    overhead_minutes: int
    total_eta_minutes: int
    coordinate_source: Literal["user_address", "city_centroid_fallback"]
    address_verified: bool
    speed_kmh_assumption: float


class RestaurantSummaryOut(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    description: str
    sanitized_description: str
    data_trust: Literal["untrusted_restaurant_metadata"] = "untrusted_restaurant_metadata"
    injection_detected: bool = False
    injection_warnings: list[str] = Field(default_factory=list)
    lat: float
    lng: float
    rating: float
    open_hours: str
    is_open: bool
    price_band: int
    min_dish_price: int | None = None
    avg_prep_minutes: int | None = None
    compatible_dish_count: int | None = None
    eta: ETABreakdownOut | None = None
    image_url: str | None = None
    image_source: str | None = None
    image_attribution: str | None = None


class DishOut(BaseModel):
    id: str
    restaurant_id: str
    name: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str] | None
    allergens_verified: bool
    price: int
    prep_minutes: int
    rating: float
    is_available: bool
    diet_compatible: bool = True
    allergen_safe: bool = True
    safety_status: Literal["SAFE", "BLOCKED", "UNVERIFIED"] = "SAFE"
    safety_warnings: list[str] = Field(default_factory=list)
    image_url: str | None = None
    image_source: str | None = None
    image_attribution: str | None = None


class MenuResponseOut(BaseModel):
    restaurant: RestaurantSummaryOut
    dishes: list[DishOut]
    total_matching_dishes: int
    profile_constraints_applied: dict[str, Any] = Field(default_factory=dict)


class CartAddItemRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    dish_id: str = Field(min_length=1, max_length=16)
    quantity: int = Field(default=1, ge=0, le=50)
    mode: Literal["add", "set"] = "add"
    replace_dish_id: str | None = Field(default=None, max_length=16)


class CartUpdateItemRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quantity: int = Field(ge=0, le=50)


class CartItemOut(BaseModel):
    dish_id: str
    name: str
    restaurant_id: str
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str] | None
    allergens_verified: bool
    quantity: int
    unit_price: int
    line_total: int
    prep_minutes: int


class CartOut(BaseModel):
    cart_id: str
    version: int
    restaurant_id: str | None
    restaurant_name: str | None
    restaurant_is_open: bool | None
    city: str | None
    items: list[CartItemOut] = Field(default_factory=list)
    item_count: int = 0
    subtotal: int = 0
    delivery_fee: int = 0
    platform_fee: int = 0
    total: int = 0
    budget_limit: int | None = None
    exceeds_budget: bool = False
    exceeds_high_value_threshold: bool = False
    high_value_threshold: int = 2000
    eta: ETABreakdownOut | None = None
    warnings: list[str] = Field(default_factory=list)


class OrderPreviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    budget: int | None = Field(default=None, gt=0, le=100000)


class OrderPreviewOut(BaseModel):
    confirmation_id: str
    expires_at: datetime
    ttl_seconds: int
    cart_version: int
    cart_fingerprint: str
    restaurant_id: str
    restaurant_name: str
    restaurant_is_open: bool
    items: list[CartItemOut]
    subtotal: int
    delivery_fee: int
    platform_fee: int
    total: int
    budget_limit: int | None
    exceeds_budget: bool
    requires_budget_override_approval: bool
    exceeds_high_value_threshold: bool
    requires_high_value_approval: bool
    high_value_threshold: int
    eta: ETABreakdownOut
    delivery_address: dict[str, Any]
    diet_validation_status: Literal["PASSED"] = "PASSED"
    allergen_validation_status: Literal["PASSED", "UNVERIFIED"] = "PASSED"
    warnings: list[str] = Field(default_factory=list)


class PlaceOrderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirmation_id: str = Field(min_length=4, max_length=128)
    high_value_confirmed: bool = False
    budget_override_confirmed: bool = False


class CancelOrderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str | None = Field(default="Cancelled by user", max_length=255)


class OrderItemOut(BaseModel):
    dish_id: str
    dish_name: str
    veg_type: str
    jain_friendly: bool
    quantity: int
    unit_price: int
    line_total: int


class OrderEventOut(BaseModel):
    from_status: str | None
    to_status: str
    actor: str
    note: str | None
    created_at: datetime


class OrderOut(BaseModel):
    order_id: str
    restaurant_id: str
    restaurant_name: str
    confirmation_id: str
    status: str
    cancellable: bool
    subtotal: int
    delivery_fee: int
    platform_fee: int
    total: int
    distance_km: float
    prep_minutes: int
    travel_minutes: int
    eta_minutes: int
    delivery_address: dict[str, Any]
    high_value_approved: bool
    budget_override_approved: bool
    cancellation_reason: str | None
    cancelled_at: datetime | None
    status_updated_at: datetime
    created_at: datetime
    items: list[OrderItemOut]
    events: list[OrderEventOut]
