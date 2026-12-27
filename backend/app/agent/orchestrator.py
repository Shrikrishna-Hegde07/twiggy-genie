"""Genie AI Agent orchestrator combining OpenAI-compatible tool calling and deterministic fallback.

Streams structured Server-Sent Events (SSE) for the frontend:
  - event: meta        (conversation_id, mode, decision)
  - event: tool_start  (tool, arguments)
  - event: tool_result (tool, ok, duration_ms, summary, error_code)
  - event: ui_payload  (restaurants, dishes, cart, preview, order, orders)
  - event: token       (text chunk)
  - event: done        (message_id, full_reply, tool_trace, state)
"""

from __future__ import annotations

import asyncio
import json
import logging
import uuid
from collections.abc import AsyncGenerator
from typing import Any

from sqlalchemy.orm import Session

from app.agent.fallback_planner import AgentTurnResult, run_deterministic_turn
from app.agent.llm_client import (
    MCP_OPENAI_TOOLS,
    build_system_prompt,
    format_tool_result_for_llm,
    get_openai_client,
)
from app.agent.mcp_bridge import AgentMCPBridge
from app.agent.policy import analyze_user_message
from app.config import get_settings
from app.database import utc_now
from app.guardrails import scan_untrusted_text
from app.models import Conversation, Message, User
from app.repositories import ConversationRepository

logger = logging.getLogger("twiggy.agent")


def _sse_event(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False, default=str)}\n\n"


async def _run_llm_turn(
    user: User,
    message: str,
    history: list[dict[str, str]],
    state: dict[str, Any],
    bridge: AgentMCPBridge,
) -> AgentTurnResult | None:
    """Run native OpenAI-compatible tool-calling loop, falling back cleanly if unavailable."""
    client = get_openai_client()
    if client is None:
        return None

    settings = get_settings()
    constraints = analyze_user_message(message, state)
    new_state = dict(state or {})
    ui_payload: dict[str, Any] = {}
    ignored_injection = False
    preview_called_this_turn = False

    user_profile = {
        "diet": user.diet,
        "allergens": list(user.allergens or []),
        "city": user.city,
        "default_budget": user.default_budget,
    }
    messages: list[dict[str, Any]] = [{"role": "system", "content": build_system_prompt(user_profile)}]
    if new_state.get("pending_confirmation_id"):
        messages.append({
            "role": "system",
            "content": (
                f"Active pending confirmation_id={new_state['pending_confirmation_id']} "
                f"(requires_high_value_approval={new_state.get('pending_high_value_approval', False)}, "
                f"requires_budget_override_approval={new_state.get('pending_budget_override_approval', False)}). "
                "Do NOT set high_value_confirmed or budget_override_confirmed true unless the user explicitly approves."
            ),
        })
    for h in history[-8:]:
        messages.append({"role": h["role"], "content": h["content"]})
    messages.append({"role": "user", "content": message})

    try:
        for _step in range(8):
            resp = await client.chat.completions.create(
                model=settings.llm_model,
                messages=messages,  # type: ignore[arg-type]
                tools=MCP_OPENAI_TOOLS,  # type: ignore[arg-type]
                tool_choice="auto",
                temperature=settings.llm_temperature,
            )
            choice = resp.choices[0].message
            if not choice.tool_calls:
                reply_text = (choice.content or "").strip() or "How can I help with your order?"
                return AgentTurnResult(
                    reply=reply_text,
                    new_state=new_state,
                    ui_payload=ui_payload,
                    decision="WAIT_CONFIRM" if new_state.get("pending_confirmation_id") else constraints.decision,
                    intent=constraints.intent,
                    asked_clarifying_question="?" in reply_text,
                    ignored_injection=ignored_injection,
                )

            messages.append(
                {
                    "role": "assistant",
                    "content": choice.content or "",
                    "tool_calls": [
                        {
                            "id": tc.id,
                            "type": "function",
                            "function": {
                                "name": tc.function.name,
                                "arguments": tc.function.arguments,
                            },
                        }
                        for tc in choice.tool_calls
                    ],
                }
            )

            for tc in choice.tool_calls:
                name = tc.function.name
                try:
                    args = json.loads(tc.function.arguments or "{}")
                except json.JSONDecodeError:
                    args = {}

                # Hard agent-side safety fence: NEVER let LLM place_order in the same turn as preview_order
                # (whether preview succeeded or failed) or without a prior turn's confirmation_id.
                if name == "preview_order":
                    preview_called_this_turn = True

                if name == "place_order" and (
                    preview_called_this_turn or not new_state.get("pending_confirmation_id")
                ):
                    ok = False
                    payload = {
                        "error": True,
                        "code": "CONFIRMATION_TURN_REQUIRED",
                        "message": "Cannot call place_order in the same turn as preview_order or without a prior turn confirmation. Present the preview and wait for explicit user approval.",
                    }
                else:
                    ok, payload, _ = await bridge.call(name, args)

                if ok:
                    if name == "search_restaurants":
                        ui_payload["restaurants"] = payload.get("restaurants", [])[:5]
                        if any(r.get("injection_detected") or scan_untrusted_text(r.get("description", "")).flagged for r in payload.get("restaurants", [])):
                            ignored_injection = True
                    elif name == "get_menu":
                        ui_payload["dishes"] = payload.get("dishes", [])[:5]
                        if payload.get("restaurant", {}).get("injection_detected"):
                            ignored_injection = True
                    elif name in ("add_to_cart", "view_cart"):
                        ui_payload["cart"] = payload.get("cart", {})
                        ui_payload["cart_updated"] = True
                        items = ui_payload["cart"].get("items", [])
                        new_state["has_cart_item"] = bool(items)
                        if items:
                            new_state["last_added_dish_id"] = items[-1]["dish_id"]
                    elif name == "preview_order":
                        preview_called_this_turn = True
                        p = payload.get("preview", {})
                        ui_payload["preview"] = p
                        new_state["pending_confirmation_id"] = p.get("confirmation_id")
                        new_state["pending_high_value_approval"] = bool(p.get("requires_high_value_approval"))
                        new_state["pending_budget_override_approval"] = bool(p.get("requires_budget_override_approval"))
                    elif name == "place_order":
                        o = payload.get("order", {})
                        ui_payload["order"] = o
                        ui_payload["cart_updated"] = True
                        new_state.pop("pending_confirmation_id", None)
                        new_state.pop("pending_high_value_approval", None)
                        new_state.pop("pending_budget_override_approval", None)
                        new_state["has_cart_item"] = False
                        new_state["last_order_id"] = o.get("order_id")
                    elif name == "track_order":
                        ui_payload["orders"] = payload.get("orders", [])
                    elif name == "cancel_order":
                        ui_payload["order"] = payload.get("order", {})

                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc.id,
                        "content": format_tool_result_for_llm(name, payload),
                    }
                )
        return AgentTurnResult(
            reply="I reached the maximum reasoning steps for this request. Please refine your request or review your cart.",
            new_state=new_state,
            ui_payload=ui_payload,
            decision="ASK",
            intent=constraints.intent,
            ignored_injection=ignored_injection,
        )
    except Exception as exc:
        logger.warning("LLM call failed (%s); falling back to deterministic MCP planner.", type(exc).__name__)
        return None


async def run_agent_turn(
    db: Session,
    user: User,
    message: str,
    conversation: Conversation | None = None,
) -> tuple[Conversation, Message, AgentTurnResult, AgentMCPBridge]:
    """Execute one full conversational turn and persist messages + state."""
    conv_repo = ConversationRepository(db)
    if conversation is None:
        title = message.strip()[:60] or "New order chat"
        conversation = Conversation(
            id=str(uuid.uuid4()),
            user_id=user.id,
            title=title,
            state={},
        )
        db.add(conversation)
        db.flush()

    history_rows = [
        {"role": m.role, "content": m.content}
        for m in (conversation.messages or [])
        if m.role in ("user", "assistant")
    ]
    user_msg = Message(
        id=str(uuid.uuid4()),
        conversation_id=conversation.id,
        role="user",
        content=message.strip(),
        tool_trace=[],
        ui_payload={},
        created_at=utc_now(),
    )
    db.add(user_msg)
    db.commit()

    bridge = AgentMCPBridge(user.id)
    settings = get_settings()
    result: AgentTurnResult | None = None
    if settings.llm_enabled:
        result = await _run_llm_turn(user, message, history_rows, dict(conversation.state or {}), bridge)
    if result is None:
        result = await run_deterministic_turn(user, message, dict(conversation.state or {}), bridge)

    assistant_msg = Message(
        id=str(uuid.uuid4()),
        conversation_id=conversation.id,
        role="assistant",
        content=result.reply,
        tool_trace=bridge.trace,
        ui_payload=result.ui_payload,
        created_at=utc_now(),
    )
    conversation.state = result.new_state
    conversation.updated_at = utc_now()
    if conversation.title in ("New order chat", "") and message.strip():
        conversation.title = message.strip()[:60]
    db.add(assistant_msg)
    db.commit()
    db.refresh(assistant_msg)
    return conversation, assistant_msg, result, bridge


async def stream_agent_turn(
    db: Session,
    user: User,
    message: str,
    conversation: Conversation,
) -> AsyncGenerator[str, None]:
    """Stream SSE events (tool trace + incremental text tokens + UI payload)."""
    settings = get_settings()
    mode = "llm" if settings.llm_enabled else "deterministic_fallback"
    yield _sse_event("meta", {"conversation_id": conversation.id, "mode": mode})

    try:
        conv, assistant_msg, result, bridge = await run_agent_turn(db, user, message, conversation=conversation)
    except Exception as exc:
        logger.exception("Genie stream turn failed: %s", type(exc).__name__)
        yield _sse_event(
            "error",
            {
                "code": "AGENT_ERROR",
                "message": "Genie encountered an unexpected error while processing your request. Please retry.",
            },
        )
        return

    # Stream readable tool trace events (redacted of secrets/tokens)
    for entry in bridge.trace:
        yield _sse_event(
            "tool_start",
            {"tool": entry["tool"], "arguments": entry["arguments"]},
        )
        yield _sse_event("tool_result", entry)

    if result.ui_payload:
        yield _sse_event("ui_payload", result.ui_payload)

    # Stream reply tokens smoothly for live chat UX
    words = result.reply.split(" ")
    chunk_size = 4
    for i in range(0, len(words), chunk_size):
        chunk = " ".join(words[i : i + chunk_size])
        if i + chunk_size < len(words):
            chunk += " "
        yield _sse_event("token", {"text": chunk})
        await asyncio.sleep(0.01)

    yield _sse_event(
        "done",
        {
            "conversation_id": conv.id,
            "message_id": assistant_msg.id,
            "decision": result.decision,
            "intent": result.intent,
            "reply": result.reply,
            "tool_trace": bridge.trace,
            "state": result.new_state,
            "title": conv.title,
        },
    )
