"""Pydantic schemas for customer support tickets, complaints, and refund requests."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

IssueCategory = Literal[
    "MISSING_ITEMS",
    "INCORRECT_ITEMS",
    "DAMAGED_PACKAGING",
    "POOR_QUALITY",
    "WRONG_RESTAURANT",
    "DELAYED_DELIVERY",
    "NOT_DELIVERED",
    "OTHER",
]

RequestType = Literal[
    "REFUND_INVESTIGATION",
    "MISSING_ITEM_ASSISTANCE",
    "REPLACEMENT_REQUEST",
    "DAMAGED_ITEM_ASSISTANCE",
    "CANCELLATION_ASSISTANCE",
]

TicketStatus = Literal[
    "SUBMITTED",
    "UNDER_REVIEW",
    "APPROVED",
    "REJECTED",
    "RESOLVED",
]


class SupportTicketCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    order_id: str = Field(min_length=4, max_length=36)
    issue_category: IssueCategory
    request_type: RequestType
    description: str = Field(min_length=10, max_length=2000)
    requested_refund_amount: int | None = Field(default=None, ge=0, le=100000)


class SupportTicketUpdateRequest(BaseModel):
    """Customer-side update: users may add details or request a review update, never self-approve."""

    model_config = ConfigDict(extra="forbid")

    description: str | None = Field(default=None, min_length=10, max_length=2000)
    requested_refund_amount: int | None = Field(default=None, ge=0, le=100000)
    status: TicketStatus | None = None


class SupportTicketEventOut(BaseModel):
    from_status: str | None
    to_status: str
    actor: str
    note: str | None
    created_at: datetime


class SupportTicketOut(BaseModel):
    ticket_id: str
    user_id: str
    order_id: str
    restaurant_name: str
    order_total: int
    order_status: str
    issue_category: IssueCategory
    request_type: RequestType
    description: str
    requested_refund_amount: int | None
    status: TicketStatus
    resolution_notes: str | None
    payment_refund_verified: bool
    simulated_resolution: bool
    refund_disclosure: str
    resolved_at: datetime | None
    created_at: datetime
    updated_at: datetime
    events: list[SupportTicketEventOut]
