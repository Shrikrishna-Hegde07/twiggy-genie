"""Customer support ticket and status audit event ORM models."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, utc_now

SUPPORT_CATEGORIES: tuple[str, ...] = (
    "MISSING_ITEMS",
    "INCORRECT_ITEMS",
    "DAMAGED_PACKAGING",
    "POOR_QUALITY",
    "WRONG_RESTAURANT",
    "DELAYED_DELIVERY",
    "NOT_DELIVERED",
    "OTHER",
)

SUPPORT_REQUEST_TYPES: tuple[str, ...] = (
    "REFUND_INVESTIGATION",
    "MISSING_ITEM_ASSISTANCE",
    "REPLACEMENT_REQUEST",
    "DAMAGED_ITEM_ASSISTANCE",
    "CANCELLATION_ASSISTANCE",
)

SUPPORT_STATUSES: tuple[str, ...] = (
    "SUBMITTED",
    "UNDER_REVIEW",
    "APPROVED",
    "REJECTED",
    "RESOLVED",
)

ALLOWED_TICKET_TRANSITIONS: dict[str, tuple[str, ...]] = {
    "SUBMITTED": ("UNDER_REVIEW", "REJECTED", "RESOLVED"),
    "UNDER_REVIEW": ("APPROVED", "REJECTED", "RESOLVED"),
    "APPROVED": ("RESOLVED",),
    "REJECTED": ("RESOLVED",),
    "RESOLVED": (),
}


class SupportTicket(Base):
    __tablename__ = "support_tickets"
    __table_args__ = (
        CheckConstraint(
            "issue_category IN ('MISSING_ITEMS','INCORRECT_ITEMS','DAMAGED_PACKAGING','POOR_QUALITY','WRONG_RESTAURANT','DELAYED_DELIVERY','NOT_DELIVERED','OTHER')",
            name="ck_support_tickets_category",
        ),
        CheckConstraint(
            "request_type IN ('REFUND_INVESTIGATION','MISSING_ITEM_ASSISTANCE','REPLACEMENT_REQUEST','DAMAGED_ITEM_ASSISTANCE','CANCELLATION_ASSISTANCE')",
            name="ck_support_tickets_request_type",
        ),
        CheckConstraint(
            "status IN ('SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','RESOLVED')",
            name="ck_support_tickets_status",
        ),
        CheckConstraint(
            "requested_refund_amount IS NULL OR requested_refund_amount >= 0",
            name="ck_support_tickets_refund_nonneg",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    order_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    issue_category: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    request_type: Mapped[str] = mapped_column(String(40), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    requested_refund_amount: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, index=True, default="SUBMITTED")
    resolution_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Never claim real money was refunded unless an actual payment provider confirms it.
    payment_refund_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    simulated_resolution: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )

    order: Mapped[Order] = relationship()
    events: Mapped[list[SupportTicketEvent]] = relationship(
        back_populates="ticket",
        cascade="all, delete-orphan",
        order_by="SupportTicketEvent.created_at",
    )


class SupportTicketEvent(Base):
    __tablename__ = "support_ticket_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticket_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("support_tickets.id", ondelete="CASCADE"), index=True, nullable=False
    )
    from_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    to_status: Mapped[str] = mapped_column(String(24), nullable=False)
    actor: Mapped[str] = mapped_column(String(64), nullable=False, default="user")
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    ticket: Mapped[SupportTicket] = relationship(back_populates="events")


from app.models.order import Order  # noqa: E402, F401
