"""Database repositories isolating SQLAlchemy queries from services."""

from __future__ import annotations

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models import Address, Dish, Restaurant, User


class UserRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, user_id: str) -> User | None:
        return self.db.scalar(
            select(User).options(joinedload(User.addresses)).where(User.id == user_id)
        )

    def get_by_email(self, email: str) -> User | None:
        return self.db.scalar(
            select(User)
            .options(joinedload(User.addresses))
            .where(func.lower(User.email) == email.strip().lower())
        )

    def get_default_address(self, user_id: str) -> Address | None:
        stmt = (
            select(Address)
            .where(Address.user_id == user_id)
            .order_by(Address.is_default.desc(), Address.created_at.desc())
        )
        return self.db.scalars(stmt).first()

    def get_address_owned(self, user_id: str, address_id: str) -> Address | None:
        return self.db.scalar(
            select(Address).where(Address.id == address_id, Address.user_id == user_id)
        )

    def list_addresses(self, user_id: str) -> list[Address]:
        return list(
            self.db.scalars(
                select(Address)
                .where(Address.user_id == user_id)
                .order_by(Address.is_default.desc(), Address.created_at.desc())
            ).all()
        )


class RestaurantRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, restaurant_id: str) -> Restaurant | None:
        return self.db.get(Restaurant, restaurant_id.strip().upper())

    def get_dish_by_id(self, dish_id: str) -> Dish | None:
        return self.db.scalar(
            select(Dish)
            .options(joinedload(Dish.restaurant))
            .where(Dish.id == dish_id.strip().upper())
        )

    def search_restaurants(
        self,
        *,
        city: str | None = None,
        cuisine: str | None = None,
        query: str | None = None,
        only_open: bool = False,
        min_rating: float | None = None,
        max_price_band: int | None = None,
    ) -> list[Restaurant]:
        stmt = select(Restaurant)
        if city:
            stmt = stmt.where(func.lower(Restaurant.city) == city.strip().lower())
        if cuisine:
            stmt = stmt.where(func.lower(Restaurant.cuisine).contains(cuisine.strip().lower()))
        if only_open:
            stmt = stmt.where(Restaurant.is_open.is_(True))
        if min_rating is not None:
            stmt = stmt.where(Restaurant.rating >= min_rating)
        if max_price_band is not None:
            stmt = stmt.where(Restaurant.price_band <= max_price_band)
        if query:
            q = query.strip().lower()
            matching_rids = (
                select(Dish.restaurant_id)
                .where(func.lower(Dish.name).contains(q))
                .distinct()
            )
            stmt = stmt.where(
                or_(
                    func.lower(Restaurant.name).contains(q),
                    func.lower(Restaurant.cuisine).contains(q),
                    func.lower(Restaurant.id) == q,
                    Restaurant.id.in_(matching_rids),
                )
            )
        stmt = stmt.order_by(Restaurant.is_open.desc(), Restaurant.rating.desc(), Restaurant.id.asc())
        return list(self.db.scalars(stmt).all())

    def get_dishes_for_restaurants(self, restaurant_ids: list[str]) -> dict[str, list[Dish]]:
        if not restaurant_ids:
            return {}
        rows = self.db.scalars(
            select(Dish).where(Dish.restaurant_id.in_(restaurant_ids)).order_by(Dish.id.asc())
        ).all()
        grouped: dict[str, list[Dish]] = {rid: [] for rid in restaurant_ids}
        for dish in rows:
            grouped.setdefault(dish.restaurant_id, []).append(dish)
        return grouped

    def get_menu(
        self,
        restaurant_id: str,
        *,
        query: str | None = None,
        min_price: int | None = None,
        max_price: int | None = None,
        veg_type: str | None = None,
        jain_only: bool = False,
        min_spice: int | None = None,
        max_spice: int | None = None,
    ) -> list[Dish]:
        stmt = select(Dish).where(Dish.restaurant_id == restaurant_id.strip().upper())
        if query:
            stmt = stmt.where(func.lower(Dish.name).contains(query.strip().lower()))
        if min_price is not None:
            stmt = stmt.where(Dish.price >= min_price)
        if max_price is not None:
            stmt = stmt.where(Dish.price <= max_price)
        if veg_type:
            stmt = stmt.where(Dish.veg_type == veg_type.strip().lower())
        if jain_only:
            stmt = stmt.where(Dish.jain_friendly.is_(True))
        if min_spice is not None:
            stmt = stmt.where(Dish.spice_level >= min_spice)
        if max_spice is not None:
            stmt = stmt.where(Dish.spice_level <= max_spice)
        stmt = stmt.order_by(Dish.rating.desc(), Dish.price.asc(), Dish.id.asc())
        return list(self.db.scalars(stmt).all())
