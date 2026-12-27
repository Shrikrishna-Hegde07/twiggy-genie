"""Authenticated customer support REST API routes (/api/support/*)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import User
from app.schemas.support import (
    SupportTicketCreateRequest,
    SupportTicketOut,
    SupportTicketUpdateRequest,
)
from app.services.support_service import SupportService

router = APIRouter(prefix="/api/support", tags=["Help & Support"])


@router.post("/tickets", response_model=SupportTicketOut, status_code=status.HTTP_201_CREATED)
def create_support_ticket(
    payload: SupportTicketCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SupportTicketOut:
    """Create a support/complaint/refund request strictly owned by the authenticated user."""
    return SupportService(db).create_ticket(current_user, payload)


@router.get("/tickets", response_model=list[SupportTicketOut])
def list_support_tickets(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[SupportTicketOut]:
    """List support tickets owned by the authenticated user."""
    return SupportService(db).list_tickets(current_user)


@router.get("/tickets/{ticket_id}", response_model=SupportTicketOut)
def get_support_ticket(
    ticket_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SupportTicketOut:
    """Retrieve a single support ticket owned by the authenticated user."""
    return SupportService(db).get_ticket(current_user, ticket_id)


@router.patch("/tickets/{ticket_id}", response_model=SupportTicketOut)
def update_support_ticket(
    ticket_id: str,
    payload: SupportTicketUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SupportTicketOut:
    """Add context or close an owned ticket; self-approval of refunds is strictly forbidden."""
    return SupportService(db).update_ticket_by_user(current_user, ticket_id, payload)
