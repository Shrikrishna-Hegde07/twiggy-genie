"""Per-request authenticated user context for MCP tool execution.

Uses contextvars so concurrent requests on /mcp are strictly isolated with zero
shared mutable global state.
"""

from __future__ import annotations

from contextvars import ContextVar, Token

from app.core import AuthenticationError

_current_user_id: ContextVar[str | None] = ContextVar("mcp_current_user_id", default=None)


def set_current_mcp_user_id(user_id: str) -> Token[str | None]:
    return _current_user_id.set(user_id)


def reset_current_mcp_user_id(token: Token[str | None]) -> None:
    _current_user_id.reset(token)


def require_current_mcp_user_id() -> str:
    user_id = _current_user_id.get()
    if not user_id:
        raise AuthenticationError("Unauthenticated MCP tool invocation.", code="UNAUTHORIZED")
    return user_id
