"""Conversation history and streaming Genie AI chat SSE routes."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.agent import stream_agent_turn
from app.auth import get_current_user
from app.core import NotFoundError
from app.database import get_db
from app.models import Conversation, User
from app.repositories import ConversationRepository
from app.schemas import (
    ChatRequest,
    ConversationDetailOut,
    ConversationSummaryOut,
    MessageOut,
)

router = APIRouter(prefix="/api", tags=["Genie Chat"])


@router.get("/conversations", response_model=list[ConversationSummaryOut])
def list_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ConversationSummaryOut]:
    repo = ConversationRepository(db)
    rows = repo.list_owned(current_user.id)
    return [
        ConversationSummaryOut(
            id=c.id,
            title=c.title,
            created_at=c.created_at,
            updated_at=c.updated_at,
            message_count=repo.count_messages(c.id),
        )
        for c in rows
    ]


@router.post("/conversations", response_model=ConversationDetailOut, status_code=status.HTTP_201_CREATED)
def create_conversation(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationDetailOut:
    conv = Conversation(
        id=str(uuid.uuid4()),
        user_id=current_user.id,
        title="New order chat",
        state={},
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return ConversationDetailOut(
        id=conv.id,
        title=conv.title,
        state={},
        messages=[],
        created_at=conv.created_at,
        updated_at=conv.updated_at,
    )


@router.get("/conversations/{conversation_id}", response_model=ConversationDetailOut)
def get_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationDetailOut:
    conv = ConversationRepository(db).get_owned(current_user.id, conversation_id)
    if conv is None:
        raise NotFoundError("Conversation not found.", code="CONVERSATION_NOT_FOUND")
    return ConversationDetailOut(
        id=conv.id,
        title=conv.title,
        state=dict(conv.state or {}),
        messages=[
            MessageOut(
                id=m.id,
                role=m.role,
                content=m.content,
                tool_trace=list(m.tool_trace or []),
                ui_payload=dict(m.ui_payload or {}),
                created_at=m.created_at,
            )
            for m in conv.messages
        ],
        created_at=conv.created_at,
        updated_at=conv.updated_at,
    )


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    conv = ConversationRepository(db).get_owned(current_user.id, conversation_id)
    if conv is None:
        raise NotFoundError("Conversation not found.", code="CONVERSATION_NOT_FOUND")
    db.delete(conv)
    db.commit()


@router.post("/chat/stream")
async def chat_stream(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    repo = ConversationRepository(db)
    conv: Conversation | None = None
    if payload.conversation_id:
        conv = repo.get_owned(current_user.id, payload.conversation_id)
        if conv is None:
            raise NotFoundError("Conversation not found.", code="CONVERSATION_NOT_FOUND")
    else:
        conv = Conversation(
            id=str(uuid.uuid4()),
            user_id=current_user.id,
            title=payload.message.strip()[:60] or "New order chat",
            state={},
        )
        db.add(conv)
        db.commit()
        conv = repo.get_owned(current_user.id, conv.id)
        assert conv is not None

    return StreamingResponse(
        stream_agent_turn(db, current_user, payload.message, conv),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
