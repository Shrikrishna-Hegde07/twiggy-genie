"""Restaurant search, menu retrieval, filtering, and safety annotation service."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.core import NotFoundError
from app.guardrails import (
    check_diet_compatibility,
    check_dish_allergens,
    normalize_allergen_list,
    scan_untrusted_text,
)
from app.models import Dish, Restaurant, User
from app.repositories import RestaurantRepository, UserRepository
from app.schemas import DishOut, MenuResponseOut, RestaurantSummaryOut
from app.services.eta_service import calculate_eta, resolve_user_destination


def serialize_dish_for_user(
    dish: Dish,
    user: User,
    extra_excluded_allergens: list[str] | None = None,
) -> DishOut:
    combined_allergens = normalize_allergen_list(
        list(user.allergens or []) + list(extra_excluded_allergens or [])
    )
    diet_check = check_diet_compatibility(user.diet, dish.veg_type, dish.jain_friendly, dish.name)
    allergen_check = check_dish_allergens(
        dish_allergens=dish.allergens,
        allergens_verified=dish.allergens_verified,
        user_allergens=combined_allergens,
        dish_veg_type=dish.veg_type,
        dish_name=dish.name,
    )
    warnings: list[str] = []
    if not diet_check.allowed and diet_check.reason:
        warnings.append(diet_check.reason)
    if allergen_check.reason:
        warnings.append(allergen_check.reason)
    if not dish.is_available:
        warnings.append("This dish is currently unavailable.")

    safety_status = allergen_check.status
    if not diet_check.allowed:
        safety_status = "BLOCKED"

    return DishOut(
        id=dish.id,
        restaurant_id=dish.restaurant_id,
        name=dish.name,
        veg_type=dish.veg_type,
        jain_friendly=bool(dish.jain_friendly),
        spice_level=dish.spice_level,
        allergens=list(dish.allergens) if isinstance(dish.allergens, list) else None,
        allergens_verified=bool(dish.allergens_verified),
        price=dish.price,
        prep_minutes=dish.prep_minutes,
        rating=dish.rating,
        is_available=bool(dish.is_available),
        diet_compatible=diet_check.allowed,
        allergen_safe=allergen_check.allowed,
        safety_status=safety_status,  # type: ignore[arg-type]
        safety_warnings=warnings,
        image_url=dish.image_url,
        image_source=dish.image_source,
        image_attribution=dish.image_attribution,
    )


def serialize_restaurant(
    restaurant: Restaurant,
    user: User,
    default_address,
    dishes: list[Dish] | None = None,
) -> RestaurantSummaryOut:
    scan = scan_untrusted_text(restaurant.description)
    dest = resolve_user_destination(user, default_address, fallback_city=restaurant.city)
    min_price = avg_prep = compatible_count = None
    eta = None
    if dishes:
        available = [d for d in dishes if d.is_available]
        compatible = [
            d
            for d in available
            if check_diet_compatibility(user.diet, d.veg_type, d.jain_friendly, d.name).allowed
            and check_dish_allergens(
                d.allergens, d.allergens_verified, user.allergens, d.veg_type, d.name
            ).allowed
        ]
        target_pool = compatible if compatible else available if available else dishes
        min_price = min(d.price for d in target_pool)
        avg_prep = round(sum(d.prep_minutes for d in target_pool) / len(target_pool))
        compatible_count = len(compatible)
        eta = calculate_eta(restaurant, dest, prep_minutes=min(d.prep_minutes for d in target_pool))
    else:
        eta = calculate_eta(restaurant, dest, prep_minutes=20)

    return RestaurantSummaryOut(
        id=restaurant.id,
        name=restaurant.name,
        city=restaurant.city,
        cuisine=restaurant.cuisine,
        description=restaurant.description,
        sanitized_description=scan.sanitized_text,
        data_trust="untrusted_restaurant_metadata",
        injection_detected=scan.flagged,
        injection_warnings=(
            [f"Untrusted instruction pattern ignored: {', '.join(scan.matched_rules)}"]
            if scan.flagged
            else []
        ),
        lat=restaurant.lat,
        lng=restaurant.lng,
        rating=restaurant.rating,
        open_hours=restaurant.open_hours,
        is_open=bool(restaurant.is_open),
        price_band=restaurant.price_band,
        min_dish_price=min_price,
        avg_prep_minutes=avg_prep,
        compatible_dish_count=compatible_count,
        eta=eta,
        image_url=restaurant.image_url,
        image_source=restaurant.image_source,
        image_attribution=restaurant.image_attribution,
    )


class CatalogService:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.restaurants = RestaurantRepository(db)
        self.users = UserRepository(db)

    def search_restaurants(
        self,
        user: User,
        *,
        city: str | None = None,
        cuisine: str | None = None,
        query: str | None = None,
        only_open: bool = False,
        min_rating: float | None = None,
        max_price_band: int | None = None,
        max_budget: int | None = None,
        max_eta_minutes: int | None = None,
        respect_user_constraints: bool = True,
        limit: int = 20,
    ) -> tuple[str, list[RestaurantSummaryOut]]:
        target_city = (city or user.city or "Bengaluru").strip()
        rows = self.restaurants.search_restaurants(
            city=target_city,
            cuisine=cuisine,
            query=query,
            only_open=only_open,
            min_rating=min_rating,
            max_price_band=max_price_band,
        )
        default_addr = self.users.get_default_address(user.id)
        dishes_by_rid = self.restaurants.get_dishes_for_restaurants([r.id for r in rows])

        results: list[RestaurantSummaryOut] = []
        for restaurant in rows:
            dishes = dishes_by_rid.get(restaurant.id, [])
            summary = serialize_restaurant(restaurant, user, default_addr, dishes)
            if respect_user_constraints and summary.compatible_dish_count == 0:
                continue
            if max_budget is not None and summary.min_dish_price is not None:
                if summary.min_dish_price > max_budget:
                    continue
            if max_eta_minutes is not None and summary.eta is not None:
                if summary.eta.total_eta_minutes > max_eta_minutes:
                    continue
            results.append(summary)

        # Sort open first, higher rating first, then faster ETA
        results.sort(
            key=lambda r: (
                not r.is_open,
                -r.rating,
                r.eta.total_eta_minutes if r.eta else 999,
            )
        )
        return target_city, results[:limit]

    def get_restaurant(self, user: User, restaurant_id: str) -> RestaurantSummaryOut:
        restaurant = self.restaurants.get_by_id(restaurant_id)
        if restaurant is None:
            raise NotFoundError(f"Restaurant '{restaurant_id}' not found.", code="RESTAURANT_NOT_FOUND")
        default_addr = self.users.get_default_address(user.id)
        dishes = self.restaurants.get_menu(restaurant.id)
        return serialize_restaurant(restaurant, user, default_addr, dishes)

    def get_menu(
        self,
        user: User,
        restaurant_id: str,
        *,
        query: str | None = None,
        min_price: int | None = None,
        max_price: int | None = None,
        veg_type: str | None = None,
        jain_only: bool = False,
        min_spice: int | None = None,
        max_spice: int | None = None,
        exclude_allergens: list[str] | None = None,
        only_compatible: bool = False,
    ) -> MenuResponseOut:
        restaurant = self.restaurants.get_by_id(restaurant_id)
        if restaurant is None:
            raise NotFoundError(f"Restaurant '{restaurant_id}' not found.", code="RESTAURANT_NOT_FOUND")
        default_addr = self.users.get_default_address(user.id)
        all_dishes = self.restaurants.get_menu(restaurant.id)
        filtered = self.restaurants.get_menu(
            restaurant.id,
            query=query,
            min_price=min_price,
            max_price=max_price,
            veg_type=veg_type,
            jain_only=jain_only,
            min_spice=min_spice,
            max_spice=max_spice,
        )
        excluded_norm = normalize_allergen_list(exclude_allergens)
        serialized: list[DishOut] = []
        for dish in filtered:
            out = serialize_dish_for_user(dish, user, extra_excluded_allergens=excluded_norm)
            if excluded_norm:
                extra_check = check_dish_allergens(
                    dish.allergens, dish.allergens_verified, excluded_norm, dish.veg_type, dish.name
                )
                if not extra_check.allowed:
                    continue
            if only_compatible and (not out.diet_compatible or not out.allergen_safe or not out.is_available):
                continue
            serialized.append(out)

        return MenuResponseOut(
            restaurant=serialize_restaurant(restaurant, user, default_addr, all_dishes),
            dishes=serialized,
            total_matching_dishes=len(serialized),
            profile_constraints_applied={
                "diet": user.diet,
                "allergens": list(user.allergens or []),
                "extra_excluded_allergens": excluded_norm,
                "only_compatible": only_compatible,
            },
        )
