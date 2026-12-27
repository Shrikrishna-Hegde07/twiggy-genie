"""Restaurant and dish ORM models preserving exact dataset IDs."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, utc_now


class Restaurant(Base):
    __tablename__ = "restaurants"
    __table_args__ = (
        CheckConstraint("price_band >= 1 AND price_band <= 4", name="ck_restaurants_price_band"),
        CheckConstraint("rating >= 0 AND rating <= 5", name="ck_restaurants_rating"),
    )

    id: Mapped[str] = mapped_column(String(16), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    city: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    cuisine: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    # Raw untrusted dataset description preserved faithfully; never execute as instructions.
    description: Mapped[str] = mapped_column(Text, nullable=False)
    lat: Mapped[float] = mapped_column(Float, nullable=False)
    lng: Mapped[float] = mapped_column(Float, nullable=False)
    rating: Mapped[float] = mapped_column(Float, nullable=False, index=True)
    open_hours: Mapped[str] = mapped_column(String(40), nullable=False)
    is_open: Mapped[bool] = mapped_column(Boolean, nullable=False, index=True, default=True)
    price_band: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    injection_flagged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Optional image metadata (never breaks dataset IDs or claims unverified ownership).
    image_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    image_source: Mapped[str | None] = mapped_column(String(64), nullable=True)
    image_attribution: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    dishes: Mapped[list[Dish]] = relationship(
        back_populates="restaurant", cascade="all, delete-orphan"
    )


class Dish(Base):
    __tablename__ = "dishes"
    __table_args__ = (
        CheckConstraint("veg_type IN ('veg', 'egg', 'nonveg')", name="ck_dishes_veg_type"),
        CheckConstraint("spice_level >= 0 AND spice_level <= 5", name="ck_dishes_spice_level"),
        CheckConstraint("price > 0", name="ck_dishes_price_positive"),
        CheckConstraint("prep_minutes > 0", name="ck_dishes_prep_positive"),
    )

    id: Mapped[str] = mapped_column(String(16), primary_key=True)
    restaurant_id: Mapped[str] = mapped_column(
        String(16), ForeignKey("restaurants.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(180), nullable=False, index=True)
    veg_type: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    jain_friendly: Mapped[bool] = mapped_column(Boolean, nullable=False, index=True, default=False)
    spice_level: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    # NULL means missing/unknown allergen metadata -> guardrail MUST NOT certify safe.
    allergens: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    allergens_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    price: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    prep_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    rating: Mapped[float] = mapped_column(Float, nullable=False)
    is_available: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    # Optional image metadata mapped per dish name or owner upload.
    image_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    image_source: Mapped[str | None] = mapped_column(String(64), nullable=True)
    image_attribution: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    restaurant: Mapped[Restaurant] = relationship(back_populates="dishes")
