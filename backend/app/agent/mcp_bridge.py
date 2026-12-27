"""MCP tool bridge used by the Genie AI Agent.

Ensures the web chat agent and evaluations call the EXACT same 8 registered MCP
tools as external MCP clients—never bypassing MCP or querying DB directly.
Records a safe, secret-redacted execution trace for live UI streaming and evals.
"""

from __future__ import annotations

import time
from typing import Any

from app.mcp import invoke_mcp_tool_for_user

_SENSITIVE_KEYS = frozenset({"token", "password", "password_hash", "authorization", "api_key", "secret", "jwt"})


def _redact(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            k: ("[REDACTED]" if k.lower() in _SENSITIVE_KEYS else _redact(v))
            for k, v in value.items()
        }
    if isinstance(value, list):
        return [_redact(v) for v in value]
    return value


def _summarize_result(tool_name: str, ok: bool, data: dict[str, Any]) -> str:
    if not ok:
        return f"{data.get('code', 'ERROR')}: {data.get('message', 'Tool failed')}"
    if tool_name == "search_restaurants":
        return f"Found {data.get('total_found', 0)} compatible restaurant(s) in {data.get('city', '')}"
    if tool_name == "get_menu":
        r = data.get("restaurant", {})
        return f"Loaded {data.get('total_matching_dishes', 0)} dish(es) from {r.get('name', r.get('id', 'restaurant'))}"
    if tool_name == "add_to_cart":
        cart = data.get("cart", {})
        return f"{data.get('message', 'Updated cart')} (total ₹{cart.get('total', 0)})"
    if tool_name == "view_cart":
        cart = data.get("cart", {})
        return f"{cart.get('item_count', 0)} item(s) in cart, total ₹{cart.get('total', 0)}"
    if tool_name == "preview_order":
        p = data.get("preview", {})
        return f"Preview ready: total ₹{p.get('total', 0)}, ETA {p.get('eta', {}).get('total_eta_minutes', '?')} min"
    if tool_name == "place_order":
        o = data.get("order", {})
        return f"Order {o.get('order_id', '')} placed ({o.get('status', '')})"
    if tool_name == "track_order":
        return f"Found {len(data.get('orders', []))} order(s)"
    if tool_name == "cancel_order":
        o = data.get("order", {})
        return f"Order {o.get('order_id', '')} status is {o.get('status', '')}"
    return "OK"


class AgentMCPBridge:
    """Executes MCP tools on behalf of an authenticated user and records trace entries."""

    def __init__(self, user_id: str) -> None:
        self.user_id = user_id
        self.trace: list[dict[str, Any]] = []
        self.call_count = 0

    async def call(
        self,
        tool_name: str,
        arguments: dict[str, Any] | None = None,
    ) -> tuple[bool, dict[str, Any], dict[str, Any]]:
        safe_args = _redact(arguments or {})
        start = time.perf_counter()
        ok, payload = await invoke_mcp_tool_for_user(self.user_id, tool_name, arguments or {})
        duration_ms = round((time.perf_counter() - start) * 1000, 1)
        self.call_count += 1
        entry = {
            "tool": tool_name,
            "arguments": safe_args,
            "ok": ok,
            "duration_ms": duration_ms,
            "summary": _summarize_result(tool_name, ok, payload),
            "error_code": None if ok else payload.get("code", "TOOL_ERROR"),
        }
        self.trace.append(entry)
        return ok, payload, entry
