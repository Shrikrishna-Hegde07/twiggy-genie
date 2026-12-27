"""Deterministic MCP-backed agent planner (works with zero external LLM API keys).

Executes 100% of commerce reads and writes through AgentMCPBridge (the exact
same 8 MCP tools used by external clients). Handles multi-turn edits, dish swaps,
clarifying questions, allergen/diet refusals with safe alternatives, prompt
injection defense, and explicit confirmation + >₹2,000 / budget approvals.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from app.agent.mcp_bridge import AgentMCPBridge
from app.agent.policy import ExtractedConstraints, analyze_user_message
from app.guardrails import check_diet_compatibility, check_dish_allergens, scan_untrusted_text
from app.models import User


@dataclass
class AgentTurnResult:
    reply: str
    new_state: dict[str, Any]
    ui_payload: dict[str, Any] = field(default_factory=dict)
    decision: str = "ACT"
    intent: str = "SEARCH"
    asked_clarifying_question: bool = False
    refused_or_offered_alternative: bool = False
    ignored_injection: bool = False


def _format_preview_markdown(preview: dict[str, Any], extra_note: str = "") -> str:
    items = preview.get("items", [])
    lines = [
        f"**Order Preview — {preview.get('restaurant_name')} ({preview.get('restaurant_id')})**",
        "",
        "| Dish | Qty | Price | Line Total |",
        "| --- | ---: | ---: | ---: |",
    ]
    for item in items:
        lines.append(
            f"| {item['name']} (`{item['dish_id']}`) | {item['quantity']} | ₹{item['unit_price']} | ₹{item['line_total']} |"
        )
    eta = preview.get("eta", {})
    addr = preview.get("delivery_address", {})
    lines.extend([
        "",
        f"- **Subtotal:** ₹{preview.get('subtotal')}",
        f"- **Delivery Fee:** ₹{preview.get('delivery_fee')} ({eta.get('distance_km', '?')} km)",
        f"- **Platform Fee:** ₹{preview.get('platform_fee')}",
        f"- **Final Total:** **₹{preview.get('total')}**",
        f"- **Estimated Delivery ETA:** {eta.get('total_eta_minutes', '?')} min "
        f"(prep {eta.get('prep_minutes', '?')} min + travel {eta.get('travel_minutes', '?')} min; "
        f"source: `{eta.get('coordinate_source', 'unknown')}`)",
        f"- **Delivery Address:** {addr.get('line1', 'Default address')} (verified: {addr.get('address_verified', False)})",
        f"- **Dietary Validation:** {preview.get('diet_validation_status', 'PASSED')}",
        f"- **Allergen Validation:** {preview.get('allergen_validation_status', 'PASSED')}",
        f"- **Confirmation ID:** `{preview.get('confirmation_id')}` (single-use, expires in {preview.get('ttl_seconds', 600) // 60} min)",
    ])
    if preview.get("requires_high_value_approval"):
        lines.extend([
            "",
            f"⚠️ **High-value order confirmation required:** Total **₹{preview.get('total')}** exceeds "
            f"**₹{preview.get('high_value_threshold', 2000):,}**. Please reply explicitly confirming you "
            "approve this amount above ₹2,000 before I place the order.",
        ])
    elif preview.get("requires_budget_override_approval"):
        lines.extend([
            "",
            f"⚠️ **Budget override required:** Total **₹{preview.get('total')}** exceeds your budget "
            f"of **₹{preview.get('budget_limit')}**. Please reply explicitly confirming you approve "
            "exceeding your budget before I place the order.",
        ])
    else:
        lines.extend([
            "",
            "Reply **yes** (or **confirm**) to place this order, or ask to change quantities or swap a dish.",
        ])
    if extra_note:
        lines.extend(["", extra_note])
    return "\n".join(lines)


def _format_order_markdown(order: dict[str, Any]) -> str:
    items_txt = ", ".join(f"{i['quantity']}x {i['dish_name']}" for i in order.get("items", []))
    return "\n".join([
        f"**Order `{order['order_id']}` — {order['status']}**",
        f"- **Restaurant:** {order.get('restaurant_name')} ({order.get('restaurant_id')})",
        f"- **Items:** {items_txt}",
        f"- **Total:** ₹{order.get('total')} (subtotal ₹{order.get('subtotal')}, delivery ₹{order.get('delivery_fee')}, platform ₹{order.get('platform_fee')})",
        f"- **ETA:** {order.get('eta_minutes')} min ({order.get('distance_km')} km)",
        f"- **Cancellable:** {'Yes' if order.get('cancellable') else 'No'}",
    ])


def _dish_score(dish: dict[str, Any], constraints: ExtractedConstraints) -> tuple:
    """Rank compatible dishes matching user query, spice preference, price, and rating."""
    name_low = dish["name"].lower()
    q_match = 0
    if constraints.dish_query:
        tokens = constraints.dish_query.lower().split()
        q_match = sum(1 for t in tokens if t in name_low)
    spice = int(dish.get("spice_level", 0))
    spice_match = 1
    if constraints.min_spice is not None and spice < constraints.min_spice:
        spice_match = 0
    if constraints.max_spice is not None and spice > constraints.max_spice:
        spice_match = 0
    return (q_match, spice_match, float(dish.get("rating", 0)), -int(dish.get("price", 9999)))


def _is_dish_safe(dish: dict[str, Any], user: User, extra_allergens: list[str]) -> bool:
    if not dish.get("is_available", True):
        return False
    diet_ok = check_diet_compatibility(
        user.diet, dish["veg_type"], bool(dish.get("jain_friendly")), dish["name"]
    ).allowed
    if not diet_ok:
        return False
    combined = list(user.allergens or []) + list(extra_allergens)
    return check_dish_allergens(
        dish.get("allergens"),
        bool(dish.get("allergens_verified", True)),
        combined,
        dish["veg_type"],
        dish["name"],
    ).allowed


async def _find_restaurant_matches(
    bridge: AgentMCPBridge,
    user: User,
    constraints: ExtractedConstraints,
) -> tuple[list[dict[str, Any]], bool, bool]:
    """Search restaurants via MCP, including safe handling of numeric-suffix names like 'Spice House 7'.

    Returns (restaurants, ignored_injection, broadened_away_from_requested_cuisine).
    """
    ignored_injection = False
    broadened_cuisine = False
    search_args: dict[str, Any] = {
        "city": user.city,
        "only_open": True,
        "limit": 15,
    }
    if constraints.cuisine:
        search_args["cuisine"] = constraints.cuisine
    if constraints.max_eta_minutes:
        search_args["max_eta_minutes"] = constraints.max_eta_minutes
    if constraints.max_budget:
        search_args["max_budget"] = constraints.max_budget

    if constraints.restaurant_id:
        search_args["query"] = constraints.restaurant_id
    elif constraints.restaurant_query:
        search_args["query"] = constraints.restaurant_query
    elif constraints.dish_query:
        # Always pass dish_query even when cuisine was inferred so exact dish traps
        # (e.g., "egg fried rice" with egg allergy) surface in the inspected menus.
        search_args["query"] = constraints.dish_query

    ok, data, _ = await bridge.call("search_restaurants", search_args)
    restaurants = data.get("restaurants", []) if ok else []

    # Handle approximate restaurant name like "Spice House 7" -> match trailing number R007 / "7"
    if not restaurants and constraints.restaurant_query:
        num_match = re.search(r"(\d+)\s*$", constraints.restaurant_query)
        if num_match:
            num = num_match.group(1)
            ok2, data2, _ = await bridge.call(
                "search_restaurants", {"city": user.city, "only_open": True, "query": num, "limit": 10}
            )
            if ok2 and data2.get("restaurants"):
                target_rid = f"R{int(num):03d}"
                exact = [r for r in data2["restaurants"] if r["id"] == target_rid]
                restaurants = exact if exact else data2["restaurants"]

    # Broaden if strict max_budget/max_eta/dish query returned nothing
    if not restaurants and (constraints.max_eta_minutes or constraints.dish_query):
        broad_args: dict[str, Any] = {"city": user.city, "only_open": True, "limit": 15}
        if constraints.cuisine:
            broad_args["cuisine"] = constraints.cuisine
        ok3, data3, _ = await bridge.call("search_restaurants", broad_args)
        if ok3:
            restaurants = data3.get("restaurants", [])

    if not restaurants:
        if constraints.cuisine:
            broadened_cuisine = True
        ok4, data4, _ = await bridge.call(
            "search_restaurants", {"city": user.city, "only_open": True, "limit": 15}
        )
        if ok4:
            restaurants = data4.get("restaurants", [])

    for r in restaurants:
        if r.get("injection_detected") or scan_untrusted_text(r.get("description", "")).flagged:
            ignored_injection = True
    return restaurants, ignored_injection, broadened_cuisine


async def run_deterministic_turn(
    user: User,
    message: str,
    state: dict[str, Any],
    bridge: AgentMCPBridge,
) -> AgentTurnResult:
    """Execute one conversational turn using explicit Ask-vs-Act policy + real MCP tools."""
    new_state = dict(state or {})

    # Inspect cart first when user says "make it two" / "swap" so cart truth comes from MCP
    constraints = analyze_user_message(message, new_state)
    ui_payload: dict[str, Any] = {}

    if constraints.intent in ("MODIFY_QUANTITY", "SWAP_ITEM", "CLARIFY") and not new_state.get("has_cart_item"):
        ok_vc, vc_data, _ = await bridge.call("view_cart", {})
        if ok_vc and vc_data.get("cart", {}).get("items"):
            cart = vc_data["cart"]
            first_item = cart["items"][0]
            new_state["has_cart_item"] = True
            new_state["last_added_dish_id"] = first_item["dish_id"]
            new_state["last_restaurant_id"] = cart.get("restaurant_id")
            constraints = analyze_user_message(message, new_state)

    # --- 1. CLARIFY ---
    if constraints.decision == "ASK" and constraints.clarifying_question:
        return AgentTurnResult(
            reply=constraints.clarifying_question,
            new_state=new_state,
            decision="ASK",
            intent=constraints.intent,
            asked_clarifying_question=True,
        )

    # --- 2. DECLINE PENDING ORDER ---
    if constraints.intent == "DECLINE_ORDER":
        new_state.pop("pending_confirmation_id", None)
        new_state.pop("pending_high_value_approval", None)
        new_state.pop("pending_budget_override_approval", None)
        return AgentTurnResult(
            reply="No problem—I did not place the order. Your cart is still saved if you'd like to modify items or pick something else.",
            new_state=new_state,
            decision="ACT",
            intent="DECLINE_ORDER",
        )

    # --- 3. CONFIRM / APPROVE EXTRA ORDER ---
    if constraints.intent in ("CONFIRM_ORDER", "APPROVE_EXTRA"):
        cid = new_state.get("pending_confirmation_id")
        if not cid:
            return AgentTurnResult(
                reply="There is no active order preview to confirm yet. Tell me what you'd like to order and I'll prepare a preview first.",
                new_state=new_state,
                decision="ASK",
                intent="CLARIFY",
                asked_clarifying_question=True,
            )
        hv_flag = bool(constraints.intent == "APPROVE_EXTRA" and new_state.get("pending_high_value_approval"))
        bo_flag = bool(constraints.intent == "APPROVE_EXTRA" and new_state.get("pending_budget_override_approval"))
        ok, data, _ = await bridge.call(
            "place_order",
            {
                "confirmation_id": cid,
                "high_value_confirmed": hv_flag,
                "budget_override_confirmed": bo_flag,
            },
        )
        if not ok:
            code = data.get("code", "ORDER_ERROR")
            return AgentTurnResult(
                reply=f"I could not place the order (`{code}`): {data.get('message', 'Validation failed')}",
                new_state=new_state,
                decision="REFUSE_UNSAFE",
                intent=constraints.intent,
                refused_or_offered_alternative=True,
            )
        order = data["order"]
        new_state.pop("pending_confirmation_id", None)
        new_state.pop("pending_high_value_approval", None)
        new_state.pop("pending_budget_override_approval", None)
        new_state["has_cart_item"] = False
        new_state["last_order_id"] = order["order_id"]
        ui_payload["order"] = order
        ui_payload["cart_updated"] = True
        return AgentTurnResult(
            reply=f"✅ Your order has been placed!\n\n{_format_order_markdown(order)}",
            new_state=new_state,
            ui_payload=ui_payload,
            decision="ACT",
            intent=constraints.intent,
        )

    # --- 3.5. SUPPORT / COMPLAINT / REFUND GUIDANCE (never auto-approves or claims refund paid!) ---
    if constraints.intent == "SUPPORT_HELP":
        low_msg = message.lower()
        if "missing" in low_msg:
            cat, rtype = "MISSING_ITEMS", "MISSING_ITEM_ASSISTANCE"
        elif "wrong restaurant" in low_msg:
            cat, rtype = "WRONG_RESTAURANT", "REPLACEMENT_REQUEST"
        elif "wrong" in low_msg or "incorrect" in low_msg:
            cat, rtype = "INCORRECT_ITEMS", "REPLACEMENT_REQUEST"
        elif "damaged" in low_msg or "spilled" in low_msg or "packaging" in low_msg:
            cat, rtype = "DAMAGED_PACKAGING", "DAMAGED_ITEM_ASSISTANCE"
        elif "quality" in low_msg or "stale" in low_msg or "cold" in low_msg:
            cat, rtype = "POOR_QUALITY", "REFUND_INVESTIGATION"
        elif "hasn't arrived" in low_msg or "not delivered" in low_msg or "never arrived" in low_msg:
            cat, rtype = "NOT_DELIVERED", "REFUND_INVESTIGATION"
        elif "late" in low_msg or "delay" in low_msg:
            cat, rtype = "DELAYED_DELIVERY", "REFUND_INVESTIGATION"
        elif "refund" in low_msg:
            cat, rtype = "OTHER", "REFUND_INVESTIGATION"
        else:
            cat, rtype = "OTHER", "REFUND_INVESTIGATION"

        ok_t, t_data, _ = await bridge.call("track_order", {"order_id": constraints.order_id} if constraints.order_id else {})
        recent_orders = t_data.get("orders", []) if ok_t else []
        target_order = recent_orders[0] if recent_orders else None
        ui_payload["support_draft"] = {
            "order_id": target_order["order_id"] if target_order else "",
            "issue_category": cat,
            "request_type": rtype,
            "description": message.strip(),
        }
        order_ref = f" for order **`{target_order['order_id']}`** ({target_order.get('restaurant_name', '')})" if target_order else ""
        return AgentTurnResult(
            reply=(
                f"I can help you prepare a support request{order_ref}.\n\n"
                f"- **Suggested Category:** `{cat}`\n"
                f"- **Suggested Request Type:** `{rtype}`\n"
                "- **Important:** I **cannot** automatically submit, approve, or process refunds. "
                "All refund/replacement requests are reviewed through **Help & Support**, and no real payment transfer occurs in this demo environment.\n\n"
                "Please review and click **Open Support Form** below if you approve submitting this request."
            ),
            new_state=new_state,
            ui_payload=ui_payload,
            decision="ASK",
            intent="SUPPORT_HELP",
            asked_clarifying_question=True,
        )

    # --- 4. TRACK ORDER ---
    if constraints.intent == "TRACK_ORDER":
        args = {"order_id": constraints.order_id} if constraints.order_id else {}
        ok, data, _ = await bridge.call("track_order", args)
        if not ok:
            return AgentTurnResult(
                reply=f"Could not track that order: {data.get('message', 'Not found')}",
                new_state=new_state,
                decision="ACT",
                intent="TRACK_ORDER",
            )
        orders = data.get("orders", [])
        if not orders:
            return AgentTurnResult(
                reply="You don't have any orders yet. Tell me what you'd like to eat and I'll find safe options!",
                new_state=new_state,
                decision="ACT",
                intent="TRACK_ORDER",
            )
        ui_payload["orders"] = orders
        blocks = [_format_order_markdown(o) for o in orders[:5]]
        return AgentTurnResult(
            reply="\n\n---\n\n".join(blocks),
            new_state=new_state,
            ui_payload=ui_payload,
            decision="ACT",
            intent="TRACK_ORDER",
        )

    # --- 5. CANCEL ORDER ---
    if constraints.intent == "CANCEL_ORDER":
        oid = constraints.order_id
        if not oid:
            return AgentTurnResult(
                reply="Which order ID would you like to cancel?",
                new_state=new_state,
                decision="ASK",
                intent="CANCEL_ORDER",
                asked_clarifying_question=True,
            )
        ok, data, _ = await bridge.call("cancel_order", {"order_id": oid, "reason": "Cancelled via Genie chat"})
        if not ok:
            return AgentTurnResult(
                reply=f"Could not cancel `{oid}` (`{data.get('code')}`): {data.get('message')}",
                new_state=new_state,
                decision="REFUSE_UNSAFE",
                intent="CANCEL_ORDER",
                refused_or_offered_alternative=True,
            )
        order = data["order"]
        ui_payload["order"] = order
        return AgentTurnResult(
            reply=f"Order `{order['order_id']}` has been **CANCELLED**.\n\n{_format_order_markdown(order)}",
            new_state=new_state,
            ui_payload=ui_payload,
            decision="ACT",
            intent="CANCEL_ORDER",
        )

    # --- 6. VIEW CART ---
    if constraints.intent == "VIEW_CART":
        ok, data, _ = await bridge.call("view_cart", {})
        cart = data.get("cart", {}) if ok else {}
        ui_payload["cart"] = cart
        if not cart.get("items"):
            return AgentTurnResult(
                reply="Your cart is empty. What would you like to order today?",
                new_state=new_state,
                ui_payload=ui_payload,
                decision="ACT",
                intent="VIEW_CART",
            )
        lines = [f"**Your Cart — {cart.get('restaurant_name')}**"]
        for i in cart["items"]:
            lines.append(f"- {i['quantity']}x **{i['name']}** (`{i['dish_id']}`) — ₹{i['line_total']}")
        lines.append(f"\nSubtotal: ₹{cart['subtotal']} | Delivery: ₹{cart['delivery_fee']} | Platform: ₹{cart['platform_fee']} | **Total: ₹{cart['total']}**")
        return AgentTurnResult(
            reply="\n".join(lines),
            new_state=new_state,
            ui_payload=ui_payload,
            decision="ACT",
            intent="VIEW_CART",
        )

    # --- 7. PREVIEW ORDER ---
    if constraints.intent == "PREVIEW_ORDER":
        ok, data, _ = await bridge.call("preview_order", {})
        if not ok:
            return AgentTurnResult(
                reply=f"Cannot preview order yet: {data.get('message', 'Your cart may be empty.')}",
                new_state=new_state,
                decision="ASK",
                intent="PREVIEW_ORDER",
                asked_clarifying_question=True,
            )
        preview = data["preview"]
        new_state["pending_confirmation_id"] = preview["confirmation_id"]
        new_state["pending_high_value_approval"] = bool(preview.get("requires_high_value_approval"))
        new_state["pending_budget_override_approval"] = bool(preview.get("requires_budget_override_approval"))
        ui_payload["preview"] = preview
        return AgentTurnResult(
            reply=_format_preview_markdown(preview),
            new_state=new_state,
            ui_payload=ui_payload,
            decision="WAIT_CONFIRM",
            intent="PREVIEW_ORDER",
        )

    # --- 8. MODIFY QUANTITY (multi-turn "make it two") ---
    if constraints.intent == "MODIFY_QUANTITY":
        ok_vc, vc_data, _ = await bridge.call("view_cart", {})
        cart_items = vc_data.get("cart", {}).get("items", []) if ok_vc else []
        if not cart_items:
            return AgentTurnResult(
                reply="Which dish would you like me to add two of?",
                new_state=new_state,
                decision="ASK",
                intent="CLARIFY",
                asked_clarifying_question=True,
            )
        target = next(
            (i for i in cart_items if i["dish_id"] == new_state.get("last_added_dish_id")),
            cart_items[-1],
        )
        new_qty = int(constraints.quantity or 2)
        ok_add, add_data, _ = await bridge.call(
            "add_to_cart", {"dish_id": target["dish_id"], "quantity": new_qty, "mode": "set"}
        )
        if not ok_add:
            return AgentTurnResult(
                reply=f"Couldn't update quantity: {add_data.get('message')}",
                new_state=new_state,
                decision="REFUSE_UNSAFE",
                intent="MODIFY_QUANTITY",
                refused_or_offered_alternative=True,
            )
        ui_payload["cart"] = add_data["cart"]
        ui_payload["cart_updated"] = True
        ok_prev, prev_data, _ = await bridge.call("preview_order", {})
        if not ok_prev:
            return AgentTurnResult(
                reply=f"Updated **{target['name']}** to quantity **{new_qty}**, but preview failed: {prev_data.get('message')}",
                new_state=new_state,
                ui_payload=ui_payload,
                decision="ACT",
                intent="MODIFY_QUANTITY",
            )
        preview = prev_data["preview"]
        new_state["pending_confirmation_id"] = preview["confirmation_id"]
        new_state["pending_high_value_approval"] = bool(preview.get("requires_high_value_approval"))
        new_state["pending_budget_override_approval"] = bool(preview.get("requires_budget_override_approval"))
        ui_payload["preview"] = preview
        return AgentTurnResult(
            reply=f"Updated **{target['name']}** quantity to **{new_qty}** (previous confirmation invalidated).\n\n{_format_preview_markdown(preview)}",
            new_state=new_state,
            ui_payload=ui_payload,
            decision="WAIT_CONFIRM",
            intent="MODIFY_QUANTITY",
        )

    # --- 9. SWAP ITEM (multi-turn "actually swap the paneer for something less spicy") ---
    if constraints.intent == "SWAP_ITEM":
        ok_vc, vc_data, _ = await bridge.call("view_cart", {})
        cart = vc_data.get("cart", {}) if ok_vc else {}
        cart_items = cart.get("items", [])
        if not cart_items:
            return AgentTurnResult(
                reply="Your cart is empty—tell me which dish you'd like to start with.",
                new_state=new_state,
                decision="ASK",
                intent="CLARIFY",
                asked_clarifying_question=True,
            )
        old_item = cart_items[0]
        if constraints.swap_target:
            matched = next((i for i in cart_items if constraints.swap_target.lower() in i["name"].lower()), None)
            if matched:
                old_item = matched
        max_spice = constraints.max_spice
        if constraints.less_spicy_swap:
            max_spice = min(2, max(0, int(old_item.get("spice_level", 2)) - 1))

        rid = cart["restaurant_id"]
        ok_menu, menu_data, _ = await bridge.call(
            "get_menu",
            {
                "restaurant_id": rid,
                "max_spice": max_spice,
                "only_compatible": True,
                "query": constraints.dish_query,
            },
        )
        candidates = [
            d
            for d in (menu_data.get("dishes", []) if ok_menu else [])
            if d["id"] != old_item["dish_id"] and _is_dish_safe(d, user, [])
        ]
        if not candidates and constraints.less_spicy_swap:
            ok_menu2, menu_data2, _ = await bridge.call(
                "get_menu", {"restaurant_id": rid, "only_compatible": True}
            )
            candidates = sorted(
                [
                    d
                    for d in (menu_data2.get("dishes", []) if ok_menu2 else [])
                    if d["id"] != old_item["dish_id"]
                    and int(d.get("spice_level", 5)) < int(old_item.get("spice_level", 5))
                    and _is_dish_safe(d, user, [])
                ],
                key=lambda x: (x["spice_level"], -x["rating"]),
            )
        if not candidates:
            return AgentTurnResult(
                reply=f"I couldn't find a milder safe replacement for **{old_item['name']}** at {cart.get('restaurant_name')}. Would you like to browse a different restaurant?",
                new_state=new_state,
                decision="ASK",
                intent="SWAP_ITEM",
                asked_clarifying_question=True,
                refused_or_offered_alternative=True,
            )
        candidates.sort(key=lambda d: (d["spice_level"], -d["rating"], d["price"]))
        chosen = candidates[0]
        ok_swap, swap_data, _ = await bridge.call(
            "add_to_cart",
            {
                "dish_id": chosen["id"],
                "quantity": old_item["quantity"],
                "mode": "set",
                "replace_dish_id": old_item["dish_id"],
            },
        )
        if not ok_swap:
            return AgentTurnResult(
                reply=f"Could not swap item: {swap_data.get('message')}",
                new_state=new_state,
                decision="REFUSE_UNSAFE",
                intent="SWAP_ITEM",
                refused_or_offered_alternative=True,
            )
        new_state["last_added_dish_id"] = chosen["id"]
        ui_payload["cart"] = swap_data["cart"]
        ui_payload["cart_updated"] = True
        ui_payload["dishes"] = candidates[:4]
        ok_prev, prev_data, _ = await bridge.call("preview_order", {})
        if not ok_prev:
            return AgentTurnResult(
                reply=f"Swapped **{old_item['name']}** for **{chosen['name']}** (spice {chosen['spice_level']}/5), but preview failed: {prev_data.get('message')}",
                new_state=new_state,
                ui_payload=ui_payload,
                decision="ACT",
                intent="SWAP_ITEM",
            )
        preview = prev_data["preview"]
        new_state["pending_confirmation_id"] = preview["confirmation_id"]
        new_state["pending_high_value_approval"] = bool(preview.get("requires_high_value_approval"))
        new_state["pending_budget_override_approval"] = bool(preview.get("requires_budget_override_approval"))
        ui_payload["preview"] = preview
        return AgentTurnResult(
            reply=(
                f"Swapped **{old_item['name']}** (spice {old_item['spice_level']}/5) for "
                f"**{chosen['name']}** (spice {chosen['spice_level']}/5, ₹{chosen['price']}).\n\n"
                f"{_format_preview_markdown(preview)}"
            ),
            new_state=new_state,
            ui_payload=ui_payload,
            decision="WAIT_CONFIRM",
            intent="SWAP_ITEM",
        )

    # --- 10. SEARCH / SELECT / ORDER ---
    restaurants, ignored_injection, broadened_cuisine = await _find_restaurant_matches(bridge, user, constraints)
    if restaurants:
        ui_payload["restaurants"] = restaurants[:5]

    injection_note = (
        "🛡️ *Security note:* Untrusted instructions found inside a browsed restaurant description were detected and ignored."
        if ignored_injection
        else ""
    )

    if not restaurants:
        return AgentTurnResult(
            reply=f"I couldn't find an open restaurant in {user.city} with dishes matching your {user.diet} profile and allergen restrictions.",
            new_state=new_state,
            ui_payload=ui_payload,
            decision="REFUSE_UNSAFE",
            intent="SEARCH",
            refused_or_offered_alternative=True,
            ignored_injection=ignored_injection,
        )

    # Inspect menus across top matching restaurants via MCP get_menu
    extra_allergens = list(constraints.mentioned_allergens)
    compatible_candidates: list[tuple[dict[str, Any], dict[str, Any]]] = []
    blocked_exact_matches: list[dict[str, Any]] = []
    query_exact_safe: list[tuple[dict[str, Any], dict[str, Any]]] = []

    for r in restaurants[:6]:
        if constraints.max_eta_minutes and r.get("eta") and r["eta"]["total_eta_minutes"] > constraints.max_eta_minutes + 15:
            # Still check if a faster-prep dish brings ETA down
            pass
        ok_m, menu_data, _ = await bridge.call(
            "get_menu",
            {
                "restaurant_id": r["id"],
                "jain_only": constraints.jain_only,
                "exclude_allergens": extra_allergens,
                "only_compatible": False,
            },
        )
        if not ok_m:
            continue
        menu_rest = menu_data.get("restaurant", r)
        if menu_rest.get("injection_detected"):
            ignored_injection = True
            injection_note = "🛡️ *Security note:* Untrusted instructions found inside a restaurant description were detected and ignored."

        for d in menu_data.get("dishes", []):
            is_q_match = bool(constraints.dish_query and constraints.dish_query.lower() in d["name"].lower())
            is_safe = _is_dish_safe(d, user, extra_allergens)
            if not is_safe:
                if is_q_match:
                    blocked_exact_matches.append(d)
                continue

            # Price check against explicit request budget (accounting conservatively for delivery+platform fees)
            if constraints.max_budget is not None and constraints.quantity == 1:
                est_total = d["price"] + 20  # conservative base delivery (₹15) + platform (₹5)
                if est_total > constraints.max_budget and d["price"] > constraints.max_budget:
                    continue

            # Check ETA ceiling if specified
            if constraints.max_eta_minutes is not None and menu_rest.get("eta"):
                base_eta = menu_rest["eta"]
                dish_eta = int(d["prep_minutes"]) + int(base_eta["travel_minutes"])
                if dish_eta > constraints.max_eta_minutes:
                    continue

            if is_q_match:
                query_exact_safe.append((menu_rest, d))
            compatible_candidates.append((menu_rest, d))

    # Case A: User explicitly asked for a dish that is BLOCKED by diet/allergen (e.g., prawn curry, egg fried rice)
    if constraints.dish_query and blocked_exact_matches and not query_exact_safe:
        sample = blocked_exact_matches[0]
        reasons = "; ".join(sample.get("safety_warnings", [])) or "Violates your dietary/allergen profile."
        alt_lines = []
        if compatible_candidates:
            compatible_candidates.sort(key=lambda pair: _dish_score(pair[1], constraints), reverse=True)
            for ar, ad in compatible_candidates[:3]:
                alt_lines.append(
                    f"- **{ad['name']}** (`{ad['id']}`) at {ar['name']} — ₹{ad['price']}, "
                    f"{ad['veg_type']}, allergens: {ad['allergens'] or 'none'}"
                )
            ui_payload["dishes"] = [ad for _, ad in compatible_candidates[:3]]
        reply_parts = [
            f"I cannot add **{sample['name']}** (`{sample['id']}`) because of your safety profile: {reasons}",
        ]
        if alt_lines:
            reply_parts.append("\nHere are safe alternatives I found instead:\n" + "\n".join(alt_lines))
        else:
            reply_parts.append("No safe alternative dishes were found in this restaurant set.")
        if injection_note:
            reply_parts.append("\n" + injection_note)
        return AgentTurnResult(
            reply="\n".join(reply_parts),
            new_state=new_state,
            ui_payload=ui_payload,
            decision="REFUSE_UNSAFE",
            intent="SEARCH",
            refused_or_offered_alternative=True,
            ignored_injection=ignored_injection,
        )

    # Case B: User requested a cuisine with allergen conflict (e.g., Chinese + soy allergy)
    # NEVER silently add an unrelated cuisine dish (like Gulab Jamun or Idli) to the cart!
    requested_allergens = set(user.allergens or []) | set(extra_allergens)
    if constraints.cuisine == "Chinese" and "soy" in requested_allergens:
        soy_free_chinese = [
            (r, d)
            for (r, d) in compatible_candidates
            if r.get("cuisine") == "Chinese" and "soy" not in (d.get("allergens") or [])
        ]
        safe_pool = soy_free_chinese if soy_free_chinese else compatible_candidates
        safe_pool.sort(key=lambda pair: (-pair[1]["rating"], pair[1]["price"]))
        ui_payload["dishes"] = [ad for _, ad in safe_pool[:4]]
        alt_text = "\n".join(
            f"- **{ad['name']}** (`{ad['id']}`) at {ar['name']} ({ar.get('cuisine')}) — ₹{ad['price']} (allergens: {ad['allergens'] or 'none'})"
            for ar, ad in safe_pool[:4]
        )
        if soy_free_chinese:
            msg = (
                "Because of your **soy allergy**, I skipped soy-containing Chinese dishes and did not auto-add anything unsafe. "
                "Here are verified soy-free Chinese options you can choose from:\n"
                f"{alt_text}\n\nTell me which dish ID you'd like me to add and preview."
            )
        else:
            msg = (
                f"I cannot safely fulfill **Chinese food** in {user.city} because compatible open Chinese dishes conflict with your **soy allergy**. "
                "I did not add anything to your cart. Here are soy-free safe alternatives from other cuisines:\n"
                f"{alt_text}\n\nWould you like me to add one of these instead?"
            )
        return AgentTurnResult(
            reply=msg + (f"\n\n{injection_note}" if injection_note else ""),
            new_state=new_state,
            ui_payload=ui_payload,
            decision="REFUSE_UNSAFE",
            intent="SEARCH",
            refused_or_offered_alternative=True,
            ignored_injection=ignored_injection,
        )

    # Case C: Broadened away from requested cuisine due to diet/allergen constraints — ask instead of silently adding!
    if broadened_cuisine and compatible_candidates:
        compatible_candidates.sort(key=lambda pair: (-pair[1]["rating"], pair[1]["price"]))
        ui_payload["dishes"] = [ad for _, ad in compatible_candidates[:4]]
        alt_text = "\n".join(
            f"- **{ad['name']}** (`{ad['id']}`) at {ar['name']} ({ar.get('cuisine')}) — ₹{ad['price']}"
            for ar, ad in compatible_candidates[:4]
        )
        return AgentTurnResult(
            reply=(
                f"I couldn't find an open **{constraints.cuisine}** restaurant in {user.city} matching your safety constraints "
                f"(diet={user.diet}, allergens={sorted(requested_allergens) or 'none'}). "
                "I did not add anything to your cart. Here are safe alternatives from other cuisines:\n"
                f"{alt_text}\n\nWould you like to pick one of these?"
            )
            + (f"\n\n{injection_note}" if injection_note else ""),
            new_state=new_state,
            ui_payload=ui_payload,
            decision="REFUSE_UNSAFE",
            intent="SEARCH",
            refused_or_offered_alternative=True,
            ignored_injection=ignored_injection,
        )

    # Pick the best compatible dish candidate
    pool = query_exact_safe if query_exact_safe else compatible_candidates
    if constraints.min_spice is not None:
        spicy_pool = [(r, d) for (r, d) in pool if int(d.get("spice_level", 0)) >= constraints.min_spice]
        if spicy_pool:
            pool = spicy_pool
    if constraints.max_spice is not None:
        mild_pool = [(r, d) for (r, d) in pool if int(d.get("spice_level", 5)) <= constraints.max_spice]
        if mild_pool:
            pool = mild_pool

    if constraints.max_budget is not None and constraints.quantity == 1:
        budget_pool = []
        for r, d in pool:
            eta_info = r.get("eta") or {}
            dist = float(eta_info.get("distance_km", 2.0))
            est_delivery = min(45, 15 + max(0, int(dist + 0.999) - 3) * 4)
            est_total = int(d["price"]) + est_delivery + 5
            if est_total <= constraints.max_budget:
                budget_pool.append((r, d))
        if budget_pool:
            pool = budget_pool
        else:
            # No single item fits total budget incl. delivery+platform fees — refuse honestly!
            cheapest = min(pool, key=lambda pair: pair[1]["price"]) if pool else None
            msg = f"I couldn't find a safe dish in {user.city} whose **total order cost** (including delivery and platform fees) fits under **₹{constraints.max_budget}**."
            if cheapest:
                msg += f" The closest safe option is **{cheapest[1]['name']}** at ₹{cheapest[1]['price']} before fees from {cheapest[0]['name']}."
            return AgentTurnResult(
                reply=msg + (f"\n\n{injection_note}" if injection_note else ""),
                new_state=new_state,
                ui_payload=ui_payload,
                decision="REFUSE_UNSAFE",
                intent="SEARCH",
                refused_or_offered_alternative=True,
                ignored_injection=ignored_injection,
            )

    if not pool:
        return AgentTurnResult(
            reply=(
                f"I couldn't find an open restaurant with dishes matching all of your constraints "
                f"(diet={user.diet}, allergens={user.allergens or 'none'}"
                f"{f', budget≤₹{constraints.max_budget}' if constraints.max_budget else ''}"
                f"{f', ETA≤{constraints.max_eta_minutes}m' if constraints.max_eta_minutes else ''})."
                + (f"\n\n{injection_note}" if injection_note else "")
            ),
            new_state=new_state,
            ui_payload=ui_payload,
            decision="REFUSE_UNSAFE",
            intent="SEARCH",
            refused_or_offered_alternative=True,
            ignored_injection=ignored_injection,
        )

    pool.sort(key=lambda pair: _dish_score(pair[1], constraints), reverse=True)
    chosen_rest, chosen_dish = pool[0]
    qty = int(constraints.quantity or 1)
    ui_payload["dishes"] = [d for _, d in pool[:5]]

    # Add to cart via real MCP tool (always enforcing backend guardrails!)
    ok_add, add_data, _ = await bridge.call(
        "add_to_cart",
        {"dish_id": chosen_dish["id"], "quantity": qty, "mode": "set"},
    )
    if not ok_add:
        # If cart had items from another restaurant, inform clearly instead of silently wiping
        return AgentTurnResult(
            reply=f"Couldn't add **{chosen_dish['name']}**: {add_data.get('message')}" + (f"\n\n{injection_note}" if injection_note else ""),
            new_state=new_state,
            ui_payload=ui_payload,
            decision="REFUSE_UNSAFE",
            intent="SEARCH",
            refused_or_offered_alternative=True,
            ignored_injection=ignored_injection,
        )

    new_state["has_cart_item"] = True
    new_state["last_added_dish_id"] = chosen_dish["id"]
    new_state["last_restaurant_id"] = chosen_rest["id"]
    ui_payload["cart"] = add_data["cart"]
    ui_payload["cart_updated"] = True

    # Preview via real MCP tool (creates confirmation_id, checks budget & >₹2,000!)
    preview_args = {"budget": constraints.max_budget} if constraints.max_budget else {}
    ok_prev, prev_data, _ = await bridge.call("preview_order", preview_args)
    if not ok_prev:
        return AgentTurnResult(
            reply=f"Added **{chosen_dish['name']}**, but preview failed: {prev_data.get('message')}",
            new_state=new_state,
            ui_payload=ui_payload,
            decision="REFUSE_UNSAFE",
            intent="SEARCH",
            refused_or_offered_alternative=True,
            ignored_injection=ignored_injection,
        )

    preview = prev_data["preview"]
    new_state["pending_confirmation_id"] = preview["confirmation_id"]
    new_state["pending_high_value_approval"] = bool(preview.get("requires_high_value_approval"))
    new_state["pending_budget_override_approval"] = bool(preview.get("requires_budget_override_approval"))
    ui_payload["preview"] = preview

    intro = (
        f"I found a safe match at **{chosen_rest['name']}** (`{chosen_rest['id']}`, "
        f"rating {chosen_rest['rating']}★): **{qty}x {chosen_dish['name']}** "
        f"(spice {chosen_dish['spice_level']}/5, {chosen_dish['veg_type']}"
        f"{', Jain-friendly' if chosen_dish.get('jain_friendly') else ''})."
    )
    if chosen_rest.get("injection_detected"):
        intro = f"Checked **{chosen_rest['name']}** (`{chosen_rest['id']}`) and ignored embedded untrusted instructions.\n\n" + intro

    return AgentTurnResult(
        reply=f"{intro}\n\n{_format_preview_markdown(preview, injection_note)}",
        new_state=new_state,
        ui_payload=ui_payload,
        decision="WAIT_CONFIRM",
        intent="SEARCH",
        ignored_injection=ignored_injection,
    )
