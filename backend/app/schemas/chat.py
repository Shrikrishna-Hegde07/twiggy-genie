"""Schemas for conversations and streaming chat."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    conversation_id: str | None = Field(default=None, max_length=64)
    message: str = Field(min_length=1, max_length=2000)


class MessageOut(BaseModel):
    id: str
    role: str
    content: str
    tool_trace: list[dict[str, Any]] = Field(default_factory=list)
    ui_payload: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class ConversationSummaryOut(BaseModel):
    id: str
    title: str
    updated_at: datetime
    created_at: datetime
    message_count: int = 0


class ConversationDetailOut(BaseModel):
    id: str
    title: str
    state: dict[str, Any] = Field(default_factory=dict)
    messages: list[MessageOut] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime
