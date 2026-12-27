"""MCP protocol tests: exact 8 tools, typed schemas, bearer auth, confirmation security."""

from __future__ import annotations

import pytest

from app.config import MCP_TOOL_NAMES
from app.mcp import invoke_mcp_tool_for_user, mcp_server


@pytest.mark.asyncio
async def test_mcp_exposes_exact_8_typed_tools():
    tools = await mcp_server.list_tools()
    names = [t.name for t in tools]
    assert len(names) == 8
    assert set(names) == set(MCP_TOOL_NAMES)
    for t in tools:
        assert t.description
        assert t.input_schema.get("type") == "object"
        assert t.input_schema.get("additionalProperties") is False
        # Caller-supplied user_id MUST NOT exist on any MCP tool schema
        assert "user_id" not in (t.input_schema.get("properties") or {})
        assert t.output_schema is not None


def test_mcp_http_rejects_missing_and_invalid_tokens(client):
    assert client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"}).status_code == 401
    assert (
        client.post(
            "/mcp",
            headers={"Authorization": "Bearer totally-bogus"},
            json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
        ).status_code
        == 401
    )


@pytest.mark.asyncio
async def test_mcp_rejects_caller_supplied_user_id(make_eval_user):
    u = make_eval_user(diet="veg", allergens=[], city="Bengaluru")
    ok, res = await invoke_mcp_tool_for_user(
        u["user_id"], "add_to_cart", {"dish_id": "D0001", "quantity": 1, "user_id": "spoofed"}
    )
    assert ok is False
    assert res["code"] == "VALIDATION_ERROR"


@pytest.mark.asyncio
async def test_mcp_confirmation_reuse_and_clear_readd_invalidation(make_eval_user):
    u = make_eval_user(diet="veg", allergens=[], city="Bengaluru", budget=2000)
    uid = u["user_id"]

    # Add D0001, preview -> conf1
    ok, _ = await invoke_mcp_tool_for_user(uid, "add_to_cart", {"dish_id": "D0001", "quantity": 1})
    assert ok
    ok, prev1 = await invoke_mcp_tool_for_user(uid, "preview_order", {})
    assert ok
    conf1 = prev1["preview"]["confirmation_id"]

    # Remove D0001 and re-add exact same D0001 -> cart.version incremented so conf1 MUST fail!
    ok, _ = await invoke_mcp_tool_for_user(uid, "add_to_cart", {"dish_id": "D0001", "quantity": 0, "mode": "set"})
    assert ok
    ok, _ = await invoke_mcp_tool_for_user(uid, "add_to_cart", {"dish_id": "D0001", "quantity": 1, "mode": "set"})
    assert ok
    ok_stale, stale_res = await invoke_mcp_tool_for_user(uid, "place_order", {"confirmation_id": conf1})
    assert ok_stale is False
    assert stale_res["code"] == "CART_CHANGED_AFTER_PREVIEW"

    # Fresh preview -> place once succeeds -> replay fails
    ok, prev2 = await invoke_mcp_tool_for_user(uid, "preview_order", {})
    assert ok
    conf2 = prev2["preview"]["confirmation_id"]
    ok_p1, order_res = await invoke_mcp_tool_for_user(uid, "place_order", {"confirmation_id": conf2})
    assert ok_p1 is True
    assert order_res["order"]["status"] == "PLACED"
    ok_p2, replay_res = await invoke_mcp_tool_for_user(uid, "place_order", {"confirmation_id": conf2})
    assert ok_p2 is False
    assert replay_res["code"] == "CONFIRMATION_ALREADY_USED"
