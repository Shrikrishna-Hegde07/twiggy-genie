"""Order placement (atomic single-use confirmation), tracking, and cancellation."""

from __future__ import annotations

import secrets
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import CANCELLABLE_ORDER_STATUSES, get_settings
from app.core import ConflictError, ForbiddenError, GuardrailViolationError, NotFoundError
from app.database import ensure_utc, utc_now
from app.guardrails import enforce_allergens, enforce_budget_approvals, enforce_diet
from app.models import Order, OrderConfirmation, OrderEvent, OrderItem, User
from app.repositories import CartRepository, OrderRepository, RestaurantRepository, UserRepository
from app.schemas import OrderEventOut, OrderItemOut, OrderOut
from app.services.cart_service import compute_cart_fingerprint
from app.services.eta_service import (
    calculate_delivery_fee,
    calculate_eta,
    calculate_platform_fee,
    resolve_user_destination,
)
from app.services.lifecycle_simulator import advance_due_orders_for_user


def serialize_order(order: Order) -> OrderOut:
    return OrderOut(
        order_id=order.id,
        restaurant_id=order.restaurant_id,
        restaurant_name=order.restaurant.name if order.restaurant else order.restaurant_id,
        confirmation_id=order.confirmation_id,
        status=order.status,
        cancellable=order.status in CANCELLABLE_ORDER_STATUSES,
        subtotal=order.subtotal,
        delivery_fee=order.delivery_fee,
        platform_fee=order.platform_fee,
        total=order.total,
        distance_km=order.distance_km,
        prep_minutes=order.prep_minutes,
        travel_minutes=order.travel_minutes,
        eta_minutes=order.eta_minutes,
        delivery_address=dict(order.delivery_address_snapshot or {}),
        high_value_approved=bool(order.high_value_approved),
        budget_override_approved=bool(order.budget_override_approved),
        cancellation_reason=order.cancellation_reason,
        cancelled_at=ensure_utc(order.cancelled_at),
        status_updated_at=ensure_utc(order.status_updated_at) or order.created_at,
        created_at=ensure_utc(order.created_at) or order.created_at,
        items=[
            OrderItemOut(
                dish_id=i.dish_id,
                dish_name=i.dish_name,
                veg_type=i.veg_type,
                jain_friendly=bool(i.jain_friendly),
                quantity=i.quantity,
                unit_price=i.unit_price,
                line_total=i.line_total,
            )
            for i in order.items
        ],
        events=[
            OrderEventOut(
                from_status=e.from_status,
                to_status=e.to_status,
                actor=e.actor,
                note=e.note,
                created_at=ensure_utc(e.created_at) or order.created_at,
            )
            for e in order.events
        ],
    )


class OrderService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.orders = OrderRepository(db)
        self.carts = CartRepository(db)
        self.restaurants = RestaurantRepository(db)
        self.users = UserRepository(db)

    def place_order(
        self,
        user: User,
        *,
        confirmation_id: str,
        high_value_confirmed: bool = False,
        budget_override_confirmed: bool = False,
    ) -> OrderOut:
        settings = get_settings()
        cid = (confirmation_id or "").strip()
        if not cid:
            raise GuardrailViolationError(
                code="CONFIRMATION_REQUIRED",
                message="A valid confirmation_id from preview_order is required to place an order.",
            )

        now = utc_now()
        try:
            # 1. Fetch confirmation with row lock on PostgreSQL
            conf = self.carts.get_confirmation(cid, for_update=True)
            if conf is None:
                raise GuardrailViolationError(
                    code="INVALID_CONFIRMATION_ID",
                    message="Confirmation ID was not found. Call preview_order first.",
                )

            # 2. Strict ownership enforcement (never allow cross-user reuse)
            if conf.user_id != user.id:
                raise ForbiddenError(
                    message="This confirmation ID does not belong to your account.",
                    code="CONFIRMATION_OWNERSHIP_VIOLATION",
                )

            # 3. Single-use check
            if conf.is_used:
                raise ConflictError(
                    code="CONFIRMATION_ALREADY_USED",
                    message="This confirmation ID has already been used to place an order.",
                    details={"order_id": conf.order_id},
                )

            # 4. Invalidation check (cart mutated after preview)
            if conf.invalidated_at is not None:
                raise ConflictError(
                    code="CART_CHANGED_AFTER_PREVIEW",
                    message="Your cart changed after preview_order. Please call preview_order again.",
                )

            # 5. Expiration check
            expires_at = ensure_utc(conf.expires_at)
            if expires_at is None or expires_at <= now:
                raise ConflictError(
                    code="CONFIRMATION_EXPIRED",
                    message="This confirmation ID has expired. Please call preview_order again.",
                )

            # 6. Load live cart and check staleness / fingerprint match
            cart = self.carts.get_or_create_cart(user.id, for_update=True)
            if cart.id != conf.cart_id or not cart.items or cart.restaurant is None:
                raise ConflictError(
                    code="CART_CHANGED_AFTER_PREVIEW",
                    message="Your cart no longer matches the preview. Please call preview_order again.",
                )

            restaurant = self.restaurants.get_by_id(cart.restaurant_id or "")
            if restaurant is None or restaurant.id != conf.restaurant_id:
                raise ConflictError(
                    code="CART_CHANGED_AFTER_PREVIEW",
                    message="The restaurant in your cart changed after preview_order.",
                )

            # 7. Re-check restaurant availability right before placement (prevents stale-cart ordering)
            if not restaurant.is_open:
                raise GuardrailViolationError(
                    code="RESTAURANT_CLOSED",
                    message=f"Cannot place order: '{restaurant.name}' ({restaurant.id}) is currently closed.",
                    details={"restaurant_id": restaurant.id},
                )

            # 8. Re-validate EVERY item: availability, diet, allergens, live prices
            fingerprint_items = []
            subtotal = 0
            max_prep = 0
            order_items_to_create: list[OrderItem] = []

            for item in cart.items:
                dish = item.dish
                if not dish.is_available:
                    raise GuardrailViolationError(
                        code="DISH_UNAVAILABLE",
                        message=f"'{dish.name}' ({dish.id}) is no longer available.",
                        details={"dish_id": dish.id},
                    )
                enforce_diet(user.diet, dish.veg_type, dish.jain_friendly, dish.name, dish.id)
                enforce_allergens(
                    dish.allergens, dish.allergens_verified, user.allergens, dish.veg_type, dish.name, dish.id
                )
                live_price = int(dish.price)
                line_total = live_price * int(item.quantity)
                subtotal += line_total
                max_prep = max(max_prep, int(dish.prep_minutes))
                fingerprint_items.append(
                    {"dish_id": dish.id, "quantity": int(item.quantity), "unit_price": live_price}
                )
                order_items_to_create.append(
                    OrderItem(
                        dish_id=dish.id,
                        dish_name=dish.name,
                        veg_type=dish.veg_type,
                        jain_friendly=bool(dish.jain_friendly),
                        quantity=int(item.quantity),
                        unit_price=live_price,
                        line_total=line_total,
                    )
                )

            default_addr = self.users.get_default_address(user.id)
            dest = resolve_user_destination(user, default_addr, fallback_city=restaurant.city)
            current_fp = compute_cart_fingerprint(
                user_id=user.id,
                cart_id=cart.id,
                cart_version=cart.version,
                restaurant_id=restaurant.id,
                destination=dest,
                items=fingerprint_items,
            )
            if current_fp != conf.cart_fingerprint or cart.version != conf.cart_version:
                raise ConflictError(
                    code="CART_CHANGED_AFTER_PREVIEW",
                    message="Your cart, prices, or delivery address changed after preview_order. Call preview_order again.",
                )

            eta = calculate_eta(restaurant, dest, prep_minutes=max_prep)
            delivery_fee = calculate_delivery_fee(eta.distance_km)
            platform_fee = calculate_platform_fee()
            total = subtotal + delivery_fee + platform_fee
            if total != conf.total:
                raise ConflictError(
                    code="TOTAL_CHANGED_AFTER_PREVIEW",
                    message="Order total changed since preview_order. Call preview_order again.",
                )

            # 9. Re-enforce budget & >₹2,000 explicit approval rules
            effective_budget = conf.budget_limit_snapshot
            if user.default_budget is not None:
                effective_budget = (
                    min(effective_budget, user.default_budget)
                    if effective_budget is not None
                    else user.default_budget
                )
            budget_check = enforce_budget_approvals(
                total=total,
                budget_limit=effective_budget,
                high_value_threshold=settings.high_value_threshold_inr,
                high_value_confirmed=high_value_confirmed,
                budget_override_confirmed=budget_override_confirmed,
            )

            # 10. Atomic single-use confirmation consumption (works identically on PostgreSQL & SQLite)
            order_id = f"ORD-{secrets.token_hex(4).upper()}"
            consumed = self.db.execute(
                update(OrderConfirmation)
                .where(
                    OrderConfirmation.id == cid,
                    OrderConfirmation.user_id == user.id,
                    OrderConfirmation.is_used.is_(False),
                    OrderConfirmation.invalidated_at.is_(None),
                    OrderConfirmation.expires_at > now,
                )
                .values(is_used=True, used_at=now, order_id=order_id)
                .execution_options(synchronize_session=False)
            )
            if consumed.rowcount != 1:
                self.db.rollback()
                raise ConflictError(
                    code="CONFIRMATION_ALREADY_USED",
                    message="This confirmation ID was already consumed or expired.",
                )

            # 11. Create order + items + initial PLACED event
            order = Order(
                id=order_id,
                user_id=user.id,
                restaurant_id=restaurant.id,
                confirmation_id=cid,
                status="PLACED",
                subtotal=subtotal,
                delivery_fee=delivery_fee,
                platform_fee=platform_fee,
                total=total,
                delivery_address_snapshot=dest.snapshot,
                distance_km=eta.distance_km,
                prep_minutes=eta.prep_minutes,
                travel_minutes=eta.travel_minutes,
                eta_minutes=eta.total_eta_minutes,
                high_value_approved=bool(budget_check.requires_high_value_approval and high_value_confirmed),
                budget_override_approved=bool(
                    budget_check.requires_budget_override_approval and budget_override_confirmed
                ),
                version=1,
                status_updated_at=now,
                created_at=now,
                updated_at=now,
            )
            self.db.add(order)
            self.db.flush()

            for oi in order_items_to_create:
                oi.order_id = order.id
                self.db.add(oi)

            self.db.add(
                OrderEvent(
                    order_id=order.id,
                    from_status=None,
                    to_status="PLACED",
                    actor="user",
                    note="Order placed with verified single-use confirmation.",
                    created_at=now,
                )
            )

            # 12. Clear the cart atomically so it cannot be accidentally reordered
            for item in list(cart.items):
                self.db.delete(item)
            cart.restaurant_id = None
            cart.version = int(cart.version) + 1
            cart.updated_at = now

            self.db.commit()
        except IntegrityError as exc:
            self.db.rollback()
            raise ConflictError(
                code="DUPLICATE_ORDER_PREVENTED",
                message="Duplicate order prevented by confirmation uniqueness lock.",
            ) from exc
        except Exception:
            self.db.rollback()
            raise

        created = self.orders.get_owned_order(user.id, order_id)
        assert created is not None
        return serialize_order(created)

    def track_orders(self, user: User, order_id: str | None = None) -> list[OrderOut]:
        advance_due_orders_for_user(self.db, user.id, order_id=order_id)
        if order_id:
            order = self.orders.get_owned_order(user.id, order_id.strip().upper())
            if order is None:
                raise NotFoundError(
                    f"Order '{order_id}' not found for your account.",
                    code="ORDER_NOT_FOUND",
                )
            return [serialize_order(order)]
        return [serialize_order(o) for o in self.orders.list_owned_orders(user.id)]

    def cancel_order(self, user: User, order_id: str, reason: str | None = None) -> OrderOut:
        oid = order_id.strip().upper()
        order = self.orders.get_owned_order(user.id, oid, for_update=True)
        if order is None:
            raise NotFoundError(
                f"Order '{order_id}' not found for your account.",
                code="ORDER_NOT_FOUND",
            )
        if order.status not in CANCELLABLE_ORDER_STATUSES:
            raise ConflictError(
                code="ORDER_NOT_CANCELLABLE",
                message=(
                    f"Order '{order.id}' cannot be cancelled because its status is '{order.status}'. "
                    f"Cancellation is allowed only in: {', '.join(sorted(CANCELLABLE_ORDER_STATUSES))}."
                ),
                details={"order_id": order.id, "status": order.status},
            )

        now = utc_now()
        clean_reason = (reason or "Cancelled by user").strip()[:255]
        prev_status = order.status
        updated = self.db.execute(
            update(Order)
            .where(
                Order.id == order.id,
                Order.user_id == user.id,
                Order.status == prev_status,
                Order.version == order.version,
            )
            .values(
                status="CANCELLED",
                version=order.version + 1,
                status_updated_at=now,
                cancelled_at=now,
                cancellation_reason=clean_reason,
                updated_at=now,
            )
            .execution_options(synchronize_session=False)
        )
        if updated.rowcount != 1:
            self.db.rollback()
            raise ConflictError(
                code="ORDER_STATE_CONFLICT",
                message="Order status changed concurrently; please refresh and retry.",
            )

        self.db.add(
            OrderEvent(
                order_id=order.id,
                from_status=prev_status,
                to_status="CANCELLED",
                actor="user",
                note=clean_reason,
                created_at=now,
            )
        )
        self.db.commit()
        self.db.expire_all()
        refreshed = self.orders.get_owned_order(user.id, oid)
        assert refreshed is not None
        return serialize_order(refreshed)
