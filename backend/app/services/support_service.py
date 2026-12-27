"""Support ticket domain service enforcing ownership, deduplication, and safe refund rules."""

from __future__ import annotations

import secrets

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core import ConflictError, ForbiddenError, GuardrailViolationError, NotFoundError
from app.database import ensure_utc, utc_now
from app.models import (
    ALLOWED_TICKET_TRANSITIONS,
    Order,
    SupportTicket,
    SupportTicketEvent,
    User,
)
from app.schemas.support import (
    SupportTicketCreateRequest,
    SupportTicketEventOut,
    SupportTicketOut,
    SupportTicketUpdateRequest,
)

REFUND_DISCLOSURE = (
    "No real payment transfer is performed in this demo environment. "
    "Approved refund requests represent simulated support resolutions pending payment-provider verification."
)


def serialize_ticket(ticket: SupportTicket) -> SupportTicketOut:
    order = ticket.order
    return SupportTicketOut(
        ticket_id=ticket.id,
        user_id=ticket.user_id,
        order_id=ticket.order_id,
        restaurant_name=order.restaurant.name if order and order.restaurant else (order.restaurant_id if order else ""),
        order_total=int(order.total) if order else 0,
        order_status=order.status if order else "UNKNOWN",
        issue_category=ticket.issue_category,  # type: ignore[arg-type]
        request_type=ticket.request_type,  # type: ignore[arg-type]
        description=ticket.description,
        requested_refund_amount=ticket.requested_refund_amount,
        status=ticket.status,  # type: ignore[arg-type]
        resolution_notes=ticket.resolution_notes,
        payment_refund_verified=bool(ticket.payment_refund_verified),
        simulated_resolution=bool(ticket.simulated_resolution),
        refund_disclosure=REFUND_DISCLOSURE,
        resolved_at=ensure_utc(ticket.resolved_at),
        created_at=ensure_utc(ticket.created_at) or ticket.created_at,
        updated_at=ensure_utc(ticket.updated_at) or ticket.updated_at,
        events=[
            SupportTicketEventOut(
                from_status=e.from_status,
                to_status=e.to_status,
                actor=e.actor,
                note=e.note,
                created_at=ensure_utc(e.created_at) or ticket.created_at,
            )
            for e in (ticket.events or [])
        ],
    )


class SupportService:
    def __init__(self, db: Session) -> None:
        self.db = db

    def _get_owned_ticket(self, user_id: str, ticket_id: str) -> SupportTicket | None:
        return self.db.scalar(
            select(SupportTicket)
            .options(
                joinedload(SupportTicket.events),
                joinedload(SupportTicket.order).joinedload(Order.restaurant),
            )
            .where(SupportTicket.id == ticket_id.strip().upper(), SupportTicket.user_id == user_id)
            .execution_options(populate_existing=True)
        )

    def create_ticket(self, user: User, payload: SupportTicketCreateRequest) -> SupportTicketOut:
        oid = payload.order_id.strip().upper()
        order = self.db.scalar(
            select(Order)
            .options(joinedload(Order.restaurant))
            .where(Order.id == oid, Order.user_id == user.id)
        )
        if order is None:
            raise NotFoundError(
                f"Order '{oid}' was not found for your account.",
                code="ORDER_NOT_FOUND",
            )

        # Validate requested refund amount against actual order total
        if payload.requested_refund_amount is not None:
            if payload.requested_refund_amount > int(order.total):
                raise GuardrailViolationError(
                    code="REFUND_EXCEEDS_ORDER_TOTAL",
                    message=(
                        f"Requested refund amount ₹{payload.requested_refund_amount} exceeds "
                        f"the order total of ₹{order.total}."
                    ),
                    details={"order_total": int(order.total), "requested": payload.requested_refund_amount},
                )

        # Prevent duplicate open tickets for the same (user, order, issue_category)
        existing_open = self.db.scalar(
            select(SupportTicket).where(
                SupportTicket.user_id == user.id,
                SupportTicket.order_id == order.id,
                SupportTicket.issue_category == payload.issue_category,
                SupportTicket.status.in_(("SUBMITTED", "UNDER_REVIEW")),
            )
        )
        if existing_open is not None:
            raise ConflictError(
                code="DUPLICATE_SUPPORT_TICKET",
                message=(
                    f"You already have an active ticket ({existing_open.id}) for "
                    f"{payload.issue_category} on order {order.id}."
                ),
                details={"existing_ticket_id": existing_open.id},
            )

        now = utc_now()
        ticket_id = f"TKT-{secrets.token_hex(4).upper()}"
        ticket = SupportTicket(
            id=ticket_id,
            user_id=user.id,
            order_id=order.id,
            issue_category=payload.issue_category,
            request_type=payload.request_type,
            description=payload.description.strip(),
            requested_refund_amount=payload.requested_refund_amount,
            status="SUBMITTED",
            resolution_notes=None,
            payment_refund_verified=False,
            simulated_resolution=True,
            created_at=now,
            updated_at=now,
        )
        self.db.add(ticket)
        self.db.flush()
        self.db.add(
            SupportTicketEvent(
                ticket_id=ticket.id,
                from_status=None,
                to_status="SUBMITTED",
                actor="user",
                note="Support request submitted for review. No automatic refund or replacement approved.",
                created_at=now,
            )
        )
        self.db.commit()
        loaded = self._get_owned_ticket(user.id, ticket.id)
        assert loaded is not None
        return serialize_ticket(loaded)

    def list_tickets(self, user: User) -> list[SupportTicketOut]:
        rows = self.db.scalars(
            select(SupportTicket)
            .options(
                joinedload(SupportTicket.events),
                joinedload(SupportTicket.order).joinedload(Order.restaurant),
            )
            .where(SupportTicket.user_id == user.id)
            .order_by(SupportTicket.created_at.desc())
        ).unique().all()
        return [serialize_ticket(t) for t in rows]

    def get_ticket(self, user: User, ticket_id: str) -> SupportTicketOut:
        ticket = self._get_owned_ticket(user.id, ticket_id)
        if ticket is None:
            raise NotFoundError(
                f"Support ticket '{ticket_id}' not found for your account.",
                code="SUPPORT_TICKET_NOT_FOUND",
            )
        return serialize_ticket(ticket)

    def update_ticket_by_user(
        self,
        user: User,
        ticket_id: str,
        payload: SupportTicketUpdateRequest,
    ) -> SupportTicketOut:
        """Customers may add context to open tickets; they CANNOT self-approve refunds."""
        ticket = self._get_owned_ticket(user.id, ticket_id)
        if ticket is None:
            raise NotFoundError(
                f"Support ticket '{ticket_id}' not found for your account.",
                code="SUPPORT_TICKET_NOT_FOUND",
            )
        if payload.status is not None:
            if payload.status in ("APPROVED", "REJECTED", "UNDER_REVIEW"):
                raise ForbiddenError(
                    "Only support reviewers can approve, reject, or move tickets to review.",
                    code="SUPPORT_SELF_APPROVAL_FORBIDDEN",
                )
            if payload.status == "RESOLVED" and ticket.status != "RESOLVED":
                return self.transition_status(
                    ticket.id,
                    new_status="RESOLVED",
                    actor="user",
                    note="Marked resolved by customer.",
                )

        if ticket.status not in ("SUBMITTED", "UNDER_REVIEW"):
            raise ConflictError(
                code="TICKET_CLOSED",
                message=f"Ticket '{ticket.id}' is '{ticket.status}' and can no longer be edited.",
            )

        if payload.requested_refund_amount is not None:
            if payload.requested_refund_amount > int(ticket.order.total):
                raise GuardrailViolationError(
                    code="REFUND_EXCEEDS_ORDER_TOTAL",
                    message=f"Requested refund amount exceeds order total ₹{ticket.order.total}.",
                )
            ticket.requested_refund_amount = payload.requested_refund_amount
        if payload.description is not None:
            ticket.description = payload.description.strip()
        ticket.updated_at = utc_now()
        self.db.commit()
        refreshed = self._get_owned_ticket(user.id, ticket.id)
        assert refreshed is not None
        return serialize_ticket(refreshed)

    def transition_status(
        self,
        ticket_id: str,
        *,
        new_status: str,
        actor: str = "support_reviewer",
        note: str | None = None,
        resolution_notes: str | None = None,
    ) -> SupportTicketOut:
        """Service-level status transition for support review (simulated resolution, never claims real payment)."""
        ticket = self.db.scalar(
            select(SupportTicket)
            .options(
                joinedload(SupportTicket.events),
                joinedload(SupportTicket.order).joinedload(Order.restaurant),
            )
            .where(SupportTicket.id == ticket_id.strip().upper())
        )
        if ticket is None:
            raise NotFoundError(f"Support ticket '{ticket_id}' not found.", code="SUPPORT_TICKET_NOT_FOUND")

        allowed = ALLOWED_TICKET_TRANSITIONS.get(ticket.status, ())
        if new_status not in allowed:
            raise ConflictError(
                code="INVALID_TICKET_TRANSITION",
                message=f"Cannot transition ticket from '{ticket.status}' to '{new_status}'. Allowed: {allowed}.",
            )

        now = utc_now()
        prev = ticket.status
        ticket.status = new_status
        ticket.updated_at = now
        if resolution_notes is not None:
            ticket.resolution_notes = resolution_notes.strip()
        if new_status == "RESOLVED":
            ticket.resolved_at = now
        # Explicitly keep payment_refund_verified = False in simulated hackathon environment.
        ticket.payment_refund_verified = False
        ticket.simulated_resolution = True

        event_note = note or (
            f"Simulated resolution status changed to {new_status}."
            + (" No real payment transfer occurred." if new_status == "APPROVED" and ticket.requested_refund_amount else "")
        )
        self.db.add(
            SupportTicketEvent(
                ticket_id=ticket.id,
                from_status=prev,
                to_status=new_status,
                actor=actor,
                note=event_note,
                created_at=now,
            )
        )
        self.db.commit()
        loaded = self._get_owned_ticket(ticket.user_id, ticket.id)
        assert loaded is not None
        return serialize_ticket(loaded)
