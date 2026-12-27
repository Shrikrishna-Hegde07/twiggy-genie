"""Cart mutations, live pricing calculation, and single-use confirmation creation."""

from __future__ import annotations

import hashlib
import json
import secrets
from datetime import timedelta
from typing import Any

from sqlalchemy.orm import Session

from app.config import get_settings
from app.core import ConflictError, GuardrailViolationError, NotFoundError
from app.database import utc_now
from app.guardrails import (
    enforce_allergens,
    enforce_diet,
    evaluate_budget,
)
from app.models import Cart, CartItem, OrderConfirmation, User
from app.repositories import CartRepository, RestaurantRepository, UserRepository
from app.schemas import CartItemOut, CartOut, OrderPreviewOut
from app.services.eta_service import (
    ResolvedDestination,
    calculate_delivery_fee,
    calculate_eta,
    calculate_platform_fee,
    resolve_user_destination,
)


def compute_cart_fingerprint(
    *,
    user_id: str,
    cart_id: str,
    cart_version: int,
    restaurant_id: str,
    destination: ResolvedDestination,
    items: list[dict[str, Any]],
) -> str:
    canonical = {
        "user_id": user_id,
        "cart_id": cart_id,
        "cart_version": cart_version,
        "restaurant_id": restaurant_id,
        "destination": {
            "address_id": destination.address_id,
            "lat": round(destination.lat, 6),
            "lng": round(destination.lng, 6),
            "city": destination.snapshot.get("city"),
        },
        "items": sorted(
            [
                {
                    "dish_id": str(i["dish_id"]),
                    "quantity": int(i["quantity"]),
                    "unit_price": int(i["unit_price"]),
                }
                for i in items
            ],
            key=lambda x: x["dish_id"],
        ),
    }
    raw = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


class CartService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.carts = CartRepository(db)
        self.restaurants = RestaurantRepository(db)
        self.users = UserRepository(db)

    def _serialize_cart(self, user: User, cart: Cart) -> CartOut:
        settings = get_settings()
        items_out: list[CartItemOut] = []
        subtotal = 0
        max_prep = 0
        warnings: list[str] = []

        for item in cart.items:
            dish = item.dish
            live_price = int(dish.price)
            line_total = live_price * int(item.quantity)
            subtotal += line_total
            max_prep = max(max_prep, int(dish.prep_minutes))
            if not dish.is_available:
                warnings.append(f"'{dish.name}' ({dish.id}) is no longer available.")
            items_out.append(
                CartItemOut(
                    dish_id=dish.id,
                    name=dish.name,
                    restaurant_id=dish.restaurant_id,
                    veg_type=dish.veg_type,
                    jain_friendly=bool(dish.jain_friendly),
                    spice_level=dish.spice_level,
                    allergens=list(dish.allergens) if isinstance(dish.allergens, list) else None,
                    allergens_verified=bool(dish.allergens_verified),
                    quantity=int(item.quantity),
                    unit_price=live_price,
                    line_total=line_total,
                    prep_minutes=int(dish.prep_minutes),
                )
            )

        restaurant = cart.restaurant
        eta = None
        delivery_fee = 0
        platform_fee = 0
        if restaurant is not None and items_out:
            default_addr = self.users.get_default_address(user.id)
            dest = resolve_user_destination(user, default_addr, fallback_city=restaurant.city)
            eta = calculate_eta(restaurant, dest, prep_minutes=max_prep)
            delivery_fee = calculate_delivery_fee(eta.distance_km)
            platform_fee = calculate_platform_fee()
            if not restaurant.is_open:
                warnings.append(f"'{restaurant.name}' is currently closed and cannot accept orders.")

        total = subtotal + delivery_fee + platform_fee if items_out else 0
        budget_check = evaluate_budget(total, user.default_budget, settings.high_value_threshold_inr)
        warnings.extend(budget_check.warnings)

        return CartOut(
            cart_id=cart.id,
            version=cart.version,
            restaurant_id=restaurant.id if restaurant else None,
            restaurant_name=restaurant.name if restaurant else None,
            restaurant_is_open=bool(restaurant.is_open) if restaurant else None,
            city=restaurant.city if restaurant else None,
            items=items_out,
            item_count=sum(i.quantity for i in items_out),
            subtotal=subtotal,
            delivery_fee=delivery_fee,
            platform_fee=platform_fee,
            total=total,
            budget_limit=user.default_budget,
            exceeds_budget=budget_check.exceeds_budget,
            exceeds_high_value_threshold=budget_check.exceeds_high_value,
            high_value_threshold=settings.high_value_threshold_inr,
            eta=eta,
            warnings=warnings,
        )

    def _mutate_finalize(self, cart: Cart) -> None:
        cart.version = int(cart.version) + 1
        cart.updated_at = utc_now()
        self.carts.invalidate_confirmations(cart.id)

    def view_cart(self, user: User) -> CartOut:
        cart = self.carts.get_or_create_cart(user.id)
        return self._serialize_cart(user, cart)

    def add_or_update_item(
        self,
        user: User,
        *,
        dish_id: str,
        quantity: int = 1,
        mode: str = "add",
        replace_dish_id: str | None = None,
    ) -> tuple[str, CartOut]:
        norm_dish_id = dish_id.strip().upper()
        norm_replace_id = replace_dish_id.strip().upper() if replace_dish_id else None

        if mode not in ("add", "set"):
            raise GuardrailViolationError("INVALID_MODE", "Mode must be 'add' or 'set'.")
        if mode == "add" and quantity <= 0:
            raise GuardrailViolationError("INVALID_QUANTITY", "Quantity must be at least 1 when adding items.")
        if quantity < 0 or quantity > 50:
            raise GuardrailViolationError("INVALID_QUANTITY", "Quantity must be between 0 and 50.")

        cart = self.carts.get_or_create_cart(user.id, for_update=True)

        # Removal shortcut when mode='set' and quantity==0
        if mode == "set" and quantity == 0:
            return self._remove_item_from_loaded_cart(user, cart, norm_dish_id)

        dish = self.restaurants.get_dish_by_id(norm_dish_id)
        if dish is None:
            raise NotFoundError(f"Dish '{norm_dish_id}' not found.", code="DISH_NOT_FOUND")
        restaurant = dish.restaurant
        if restaurant is None:
            raise NotFoundError("Dish restaurant not found.", code="RESTAURANT_NOT_FOUND")

        # 1. Restaurant open check
        if not restaurant.is_open:
            raise GuardrailViolationError(
                code="RESTAURANT_CLOSED",
                message=f"Cannot add '{dish.name}': '{restaurant.name}' ({restaurant.id}) is currently closed.",
                details={"restaurant_id": restaurant.id, "restaurant_name": restaurant.name},
            )

        # 2. Dish availability check
        if not dish.is_available:
            raise GuardrailViolationError(
                code="DISH_UNAVAILABLE",
                message=f"Dish '{dish.name}' ({dish.id}) is currently unavailable.",
                details={"dish_id": dish.id},
            )

        # 3. Independent backend dietary guardrail
        enforce_diet(
            user_diet=user.diet,
            dish_veg_type=dish.veg_type,
            jain_friendly=dish.jain_friendly,
            dish_name=dish.name,
            dish_id=dish.id,
        )

        # 4. Independent backend allergen guardrail (including unknown/ambiguous check)
        enforce_allergens(
            dish_allergens=dish.allergens,
            allergens_verified=dish.allergens_verified,
            user_allergens=user.allergens,
            dish_veg_type=dish.veg_type,
            dish_name=dish.name,
            dish_id=dish.id,
        )

        # 5. Locate item to replace (if swapping) BEFORE mutating cart
        replace_item: CartItem | None = None
        if norm_replace_id and norm_replace_id != norm_dish_id:
            replace_item = next((i for i in cart.items if i.dish_id == norm_replace_id), None)
            if replace_item is None:
                raise NotFoundError(
                    f"Cannot swap: dish '{norm_replace_id}' is not in your cart.",
                    code="REPLACE_ITEM_NOT_IN_CART",
                )

        # 6. Single-restaurant cart enforcement (allow cross-restaurant swap only if sole item)
        remaining_other_items = [
            i for i in cart.items if replace_item is None or i.dish_id != replace_item.dish_id
        ]
        if remaining_other_items and cart.restaurant_id and cart.restaurant_id != restaurant.id:
            raise ConflictError(
                code="MULTIPLE_RESTAURANTS_NOT_ALLOWED",
                message=(
                    f"Your cart currently has items from restaurant '{cart.restaurant_id}'. "
                    f"Clear your cart before adding dishes from '{restaurant.name}' ({restaurant.id})."
                ),
                details={"cart_restaurant_id": cart.restaurant_id, "new_restaurant_id": restaurant.id},
            )

        # 7. Apply mutation atomically
        existing = next((i for i in cart.items if i.dish_id == dish.id), None)
        if replace_item is not None:
            self.db.delete(replace_item)
            cart.items = [i for i in cart.items if i.dish_id != replace_item.dish_id]

        if existing is not None:
            new_qty = quantity if mode == "set" else int(existing.quantity) + quantity
            if new_qty > 50:
                raise GuardrailViolationError("INVALID_QUANTITY", "Maximum quantity per dish is 50.")
            existing.quantity = new_qty
            existing.unit_price = int(dish.price)
            existing.updated_at = utc_now()
            action_msg = f"Updated '{dish.name}' quantity to {new_qty}."
        else:
            new_item = CartItem(
                cart_id=cart.id,
                dish_id=dish.id,
                quantity=quantity,
                unit_price=int(dish.price),
            )
            self.db.add(new_item)
            action_msg = (
                f"Swapped '{norm_replace_id}' for {quantity}x '{dish.name}' ({dish.id})."
                if replace_item is not None
                else f"Added {quantity}x '{dish.name}' ({dish.id}) from '{restaurant.name}'."
            )

        cart.restaurant_id = restaurant.id
        self._mutate_finalize(cart)
        self.db.commit()
        self.db.expire_all()
        fresh = self.carts.get_or_create_cart(user.id)
        return action_msg, self._serialize_cart(user, fresh)

    def _remove_item_from_loaded_cart(self, user: User, cart: Cart, dish_id: str) -> tuple[str, CartOut]:
        target = next((i for i in cart.items if i.dish_id == dish_id), None)
        if target is None:
            raise NotFoundError(f"Dish '{dish_id}' is not in your cart.", code="CART_ITEM_NOT_FOUND")
        dish_name = target.dish.name
        self.db.delete(target)
        remaining = [i for i in cart.items if i.dish_id != dish_id]
        if not remaining:
            cart.restaurant_id = None
        self._mutate_finalize(cart)
        self.db.commit()
        self.db.expire_all()
        fresh = self.carts.get_or_create_cart(user.id)
        return f"Removed '{dish_name}' ({dish_id}) from your cart.", self._serialize_cart(user, fresh)

    def remove_item(self, user: User, dish_id: str) -> tuple[str, CartOut]:
        cart = self.carts.get_or_create_cart(user.id, for_update=True)
        return self._remove_item_from_loaded_cart(user, cart, dish_id.strip().upper())

    def clear_cart(self, user: User) -> CartOut:
        cart = self.carts.get_or_create_cart(user.id, for_update=True)
        for item in list(cart.items):
            self.db.delete(item)
        cart.restaurant_id = None
        self._mutate_finalize(cart)
        self.db.commit()
        self.db.expire_all()
        fresh = self.carts.get_or_create_cart(user.id)
        return self._serialize_cart(user, fresh)

    def preview_order(self, user: User, requested_budget: int | None = None) -> OrderPreviewOut:
        settings = get_settings()
        cart = self.carts.get_or_create_cart(user.id, for_update=True)
        if not cart.items or cart.restaurant is None:
            raise ConflictError("EMPTY_CART", "Your cart is empty. Add at least one dish before previewing an order.")

        restaurant = cart.restaurant
        if not restaurant.is_open:
            raise GuardrailViolationError(
                code="RESTAURANT_CLOSED",
                message=f"'{restaurant.name}' ({restaurant.id}) is currently closed and cannot accept orders.",
                details={"restaurant_id": restaurant.id},
            )

        items_out: list[CartItemOut] = []
        fingerprint_items: list[dict[str, Any]] = []
        subtotal = 0
        max_prep = 0
        has_unverified_allergens = False

        for item in cart.items:
            dish = item.dish
            if not dish.is_available:
                raise GuardrailViolationError(
                    code="DISH_UNAVAILABLE",
                    message=f"'{dish.name}' ({dish.id}) is no longer available.",
                    details={"dish_id": dish.id},
                )
            enforce_diet(user.diet, dish.veg_type, dish.jain_friendly, dish.name, dish.id)
            allergen_result = enforce_allergens(
                dish.allergens, dish.allergens_verified, user.allergens, dish.veg_type, dish.name, dish.id
            )
            if allergen_result.status == "UNVERIFIED":
                has_unverified_allergens = True

            live_price = int(dish.price)
            line_total = live_price * int(item.quantity)
            subtotal += line_total
            max_prep = max(max_prep, int(dish.prep_minutes))
            fingerprint_items.append(
                {"dish_id": dish.id, "quantity": int(item.quantity), "unit_price": live_price}
            )
            items_out.append(
                CartItemOut(
                    dish_id=dish.id,
                    name=dish.name,
                    restaurant_id=dish.restaurant_id,
                    veg_type=dish.veg_type,
                    jain_friendly=bool(dish.jain_friendly),
                    spice_level=dish.spice_level,
                    allergens=list(dish.allergens) if isinstance(dish.allergens, list) else None,
                    allergens_verified=bool(dish.allergens_verified),
                    quantity=int(item.quantity),
                    unit_price=live_price,
                    line_total=line_total,
                    prep_minutes=int(dish.prep_minutes),
                )
            )

        default_addr = self.users.get_default_address(user.id)
        dest = resolve_user_destination(user, default_addr, fallback_city=restaurant.city)
        eta = calculate_eta(restaurant, dest, prep_minutes=max_prep)
        delivery_fee = calculate_delivery_fee(eta.distance_km)
        platform_fee = calculate_platform_fee()
        total = subtotal + delivery_fee + platform_fee

        # Choose the stricter of explicit request budget and profile default budget.
        effective_budget: int | None
        if requested_budget is not None and user.default_budget is not None:
            effective_budget = min(requested_budget, user.default_budget)
        else:
            effective_budget = requested_budget if requested_budget is not None else user.default_budget

        budget_check = evaluate_budget(total, effective_budget, settings.high_value_threshold_inr)
        fingerprint = compute_cart_fingerprint(
            user_id=user.id,
            cart_id=cart.id,
            cart_version=cart.version,
            restaurant_id=restaurant.id,
            destination=dest,
            items=fingerprint_items,
        )

        # Invalidate older active confirmations so only the latest preview is valid.
        self.carts.invalidate_confirmations(cart.id)

        now = utc_now()
        ttl = int(settings.confirmation_ttl_seconds)
        expires_at = now + timedelta(seconds=ttl)
        confirmation_id = f"conf_{secrets.token_urlsafe(24)}"

        snapshot = {
            "restaurant_id": restaurant.id,
            "restaurant_name": restaurant.name,
            "items": [i.model_dump(mode="json") for i in items_out],
            "subtotal": subtotal,
            "delivery_fee": delivery_fee,
            "platform_fee": platform_fee,
            "total": total,
            "eta": eta.model_dump(mode="json"),
            "delivery_address": dest.snapshot,
        }

        self.db.add(
            OrderConfirmation(
                id=confirmation_id,
                user_id=user.id,
                cart_id=cart.id,
                restaurant_id=restaurant.id,
                cart_version=cart.version,
                cart_fingerprint=fingerprint,
                cart_snapshot=snapshot,
                subtotal=subtotal,
                delivery_fee=delivery_fee,
                platform_fee=platform_fee,
                total=total,
                budget_limit_snapshot=effective_budget,
                requires_high_value_approval=budget_check.requires_high_value_approval,
                requires_budget_override_approval=budget_check.requires_budget_override_approval,
                expires_at=expires_at,
                is_used=False,
                created_at=now,
            )
        )
        self.db.commit()

        warnings = list(budget_check.warnings)
        if has_unverified_allergens:
            warnings.append("One or more dishes contain unverified allergen metadata.")
        if dest.coordinate_source == "city_centroid_fallback":
            warnings.append(
                f"ETA uses deterministic {dest.snapshot['city']} city-center fallback coordinates; street address is unverified."
            )

        return OrderPreviewOut(
            confirmation_id=confirmation_id,
            expires_at=expires_at,
            ttl_seconds=ttl,
            cart_version=cart.version,
            cart_fingerprint=fingerprint,
            restaurant_id=restaurant.id,
            restaurant_name=restaurant.name,
            restaurant_is_open=True,
            items=items_out,
            subtotal=subtotal,
            delivery_fee=delivery_fee,
            platform_fee=platform_fee,
            total=total,
            budget_limit=effective_budget,
            exceeds_budget=budget_check.exceeds_budget,
            requires_budget_override_approval=budget_check.requires_budget_override_approval,
            exceeds_high_value_threshold=budget_check.exceeds_high_value,
            requires_high_value_approval=budget_check.requires_high_value_approval,
            high_value_threshold=settings.high_value_threshold_inr,
            eta=eta,
            delivery_address=dest.snapshot,
            diet_validation_status="PASSED",
            allergen_validation_status="UNVERIFIED" if has_unverified_allergens else "PASSED",
            warnings=warnings,
        )
