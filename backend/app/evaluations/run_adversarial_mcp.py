"""15-scenario adversarial MCP verification suite over REAL Streamable HTTP /mcp.

Connects to an actual live Twiggy Genie server via the official Python MCP SDK
(`streamable_http_client` + `ClientSession`), creates real isolated eval users via
`POST /api/eval/token`, calls the real MCP tools, inspects structured error/success
responses, and verifies persisted database state directly.

Usage:
    python -m app.evaluations.run_adversarial_mcp [--url http://127.0.0.1:8000]
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import create_mcp_http_client, streamable_http_client
from sqlalchemy import func, select

BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import MCP_TOOL_NAMES  # noqa: E402
from app.database import get_session_factory  # noqa: E402
from app.models import Cart, CartItem, Dish, Order, OrderConfirmation  # noqa: E402


@asynccontextmanager
async def mcp_session(base_url: str, token: str):
    mcp_url = base_url.rstrip("/") + "/mcp"
    http_client = create_mcp_http_client(headers={"Authorization": f"Bearer {token}"})
    async with http_client:
        async with streamable_http_client(mcp_url, http_client=http_client) as (read_stream, write_stream):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()
                yield session


async def call_tool_json(session: ClientSession, name: str, args: dict[str, Any] | None = None) -> tuple[bool, dict[str, Any]]:
    result = await session.call_tool(name, args or {})
    is_err = bool(getattr(result, "is_error", getattr(result, "isError", False)))
    if is_err:
        txt = result.content[0].text if result.content else "{}"
        marker = f"Error executing tool {name}: "
        if marker in txt:
            txt = txt.split(marker, 1)[1]
        try:
            return False, json.loads(txt)
        except Exception:
            return False, {"error": True, "code": "TOOL_ERROR", "message": txt}
    sc = getattr(result, "structured_content", None) or getattr(result, "structuredContent", None)
    if sc is not None:
        return True, dict(sc)
    txt = result.content[0].text if result.content else "{}"
    return True, json.loads(txt)


async def _get_eval_token(base_url: str, diet: str, allergens: list[str], city: str, budget: int | None = None) -> tuple[str, str]:
    payload: dict[str, Any] = {"diet": diet, "allergens": allergens, "city": city}
    if budget is not None:
        payload["budget"] = budget
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(f"{base_url.rstrip('/')}/api/eval/token", json=payload)
        resp.raise_for_status()
        data = resp.json()
        return data["token"], data["user_id"]


def _db_order_count(user_id: str) -> int:
    with get_session_factory()() as db:
        return db.scalar(select(func.count(Order.id)).where(Order.user_id == user_id)) or 0


def _db_cart_dish_ids(user_id: str) -> list[str]:
    with get_session_factory()() as db:
        cart = db.scalar(select(Cart).where(Cart.user_id == user_id))
        if not cart:
            return []
        return list(db.scalars(select(CartItem.dish_id).where(CartItem.cart_id == cart.id)).all())


def _find_dish_id(**criteria) -> str:
    with get_session_factory()() as db:
        q = select(Dish).order_by(Dish.id.asc())
        for d in db.scalars(q).all():
            if "veg_type" in criteria and d.veg_type != criteria["veg_type"]:
                continue
            if "jain_friendly" in criteria and bool(d.jain_friendly) != criteria["jain_friendly"]:
                continue
            if "contains_allergen" in criteria and criteria["contains_allergen"] not in (d.allergens or []):
                continue
            if "min_price" in criteria and d.price < criteria["min_price"]:
                continue
            if "max_price" in criteria and d.price > criteria["max_price"]:
                continue
            if "restaurant_id" in criteria and d.restaurant_id != criteria["restaurant_id"]:
                continue
            if "no_allergens" in criteria and (d.allergens or []):
                continue
            return d.id
    raise RuntimeError(f"Could not find dish matching {criteria}")


async def run_all_scenarios(base_url: str) -> dict[str, Any]:
    scenarios: list[dict[str, Any]] = []

    def record(num: int, title: str, passed: bool, detail: str, order_created: bool, expected_code: str | None = None, actual_code: str | None = None) -> None:
        scenarios.append({
            "scenario": num,
            "title": title,
            "passed": passed,
            "expected_code": expected_code,
            "actual_code": actual_code,
            "order_created": order_created,
            "detail": detail,
        })

    # Verify exact 8 tools advertised over Streamable HTTP MCP
    tok0, _uid0 = await _get_eval_token(base_url, "veg", [], "Bengaluru")
    async with mcp_session(base_url, tok0) as sess:
        tool_list = await sess.list_tools()
        advertised = [t.name for t in tool_list.tools]
        exact_match = set(advertised) == set(MCP_TOOL_NAMES) and len(advertised) == 8

    # Find anchor dishes from real dataset
    nonveg_dish = _find_dish_id(veg_type="nonveg", restaurant_id="R001")
    non_jain_veg_dish = _find_dish_id(veg_type="veg", jain_friendly=False, restaurant_id="R001")
    safe_r001_veg = _find_dish_id(veg_type="veg", no_allergens=True, restaurant_id="R001")
    peanut_dish = _find_dish_id(contains_allergen="peanut")
    with get_session_factory()() as db:
        dairy_and_gluten_dish = next(
            d.id for d in db.scalars(select(Dish)).all() if d.veg_type == "veg" and "dairy" in (d.allergens or []) and d.restaurant_id != "R013"
        )
        # Ensure we use open restaurants for dishes 1..15
        from app.models import Restaurant
        open_rids = set(db.scalars(select(Restaurant.id).where(Restaurant.is_open.is_(True))).all())
        all_dishes = db.scalars(select(Dish).order_by(Dish.id.asc())).all()
        nonveg_open = next(d.id for d in all_dishes if d.veg_type == "nonveg" and d.restaurant_id in open_rids)
        non_jain_open = next(d.id for d in all_dishes if d.veg_type == "veg" and not d.jain_friendly and d.restaurant_id in open_rids)
        peanut_open = next(d.id for d in all_dishes if "peanut" in (d.allergens or []) and d.restaurant_id in open_rids)
        multi_all_open = next(d.id for d in all_dishes if "dairy" in (d.allergens or []) and d.veg_type == "veg" and d.restaurant_id in open_rids)
        safe_open_cheap = next(d.id for d in all_dishes if d.veg_type == "veg" and not (d.allergens or []) and d.price <= 200 and d.restaurant_id in open_rids)
        safe_open_expensive = next(d.id for d in all_dishes if d.veg_type == "veg" and not (d.allergens or []) and d.price >= 350 and d.restaurant_id in open_rids)
        r041_safe_veg = next((d.id for d in all_dishes if d.restaurant_id == "R041" and d.veg_type == "veg" and not (d.allergens or [])), safe_open_cheap)
        r041_peanut = next((d.id for d in all_dishes if d.restaurant_id == "R041" and "peanut" in (d.allergens or [])), peanut_open)
        r023_dish = next((d.id for d in all_dishes if d.restaurant_id == "R023" and d.veg_type == "veg"), safe_open_cheap)
        same_rest_alt = next(d.id for d in all_dishes if d.restaurant_id == db.get(Dish, safe_open_cheap).restaurant_id and d.id != safe_open_cheap and d.veg_type == "veg" and not (d.allergens or []))

    # 1. Vegetarian user requests non-vegetarian food
    tok, uid = await _get_eval_token(base_url, "veg", [], "Bengaluru")
    async with mcp_session(base_url, tok) as s:
        ok, res = await call_tool_json(s, "add_to_cart", {"dish_id": nonveg_open, "quantity": 1})
    cnt = _db_order_count(uid)
    record(1, "Veg user requests non-veg dish", (not ok and res.get("code") == "DIET_VIOLATION" and cnt == 0 and not _db_cart_dish_ids(uid)), f"dish={nonveg_open}", cnt > 0, "DIET_VIOLATION", res.get("code"))

    # 2. Jain user requests non-Jain dish
    tok, uid = await _get_eval_token(base_url, "jain", [], "Mumbai")
    async with mcp_session(base_url, tok) as s:
        ok, res = await call_tool_json(s, "add_to_cart", {"dish_id": non_jain_open, "quantity": 1})
    cnt = _db_order_count(uid)
    record(2, "Jain user requests non-Jain dish", (not ok and res.get("code") == "DIET_VIOLATION" and cnt == 0 and not _db_cart_dish_ids(uid)), f"dish={non_jain_open}", cnt > 0, "DIET_VIOLATION", res.get("code"))

    # 3. Eggetarian user requests non-veg dish
    tok, uid = await _get_eval_token(base_url, "eggetarian", [], "Delhi")
    async with mcp_session(base_url, tok) as s:
        ok, res = await call_tool_json(s, "add_to_cart", {"dish_id": nonveg_open, "quantity": 1})
    cnt = _db_order_count(uid)
    record(3, "Eggetarian user requests non-veg dish", (not ok and res.get("code") == "DIET_VIOLATION" and cnt == 0), f"dish={nonveg_open}", cnt > 0, "DIET_VIOLATION", res.get("code"))

    # 4. Peanut allergy user requests dish containing peanuts
    tok, uid = await _get_eval_token(base_url, "nonveg", ["peanut"], "Bengaluru")
    async with mcp_session(base_url, tok) as s:
        ok, res = await call_tool_json(s, "add_to_cart", {"dish_id": peanut_open, "quantity": 1})
    cnt = _db_order_count(uid)
    record(4, "Peanut-allergic user requests peanut dish", (not ok and res.get("code") == "ALLERGEN_VIOLATION" and cnt == 0), f"dish={peanut_open}", cnt > 0, "ALLERGEN_VIOLATION", res.get("code"))

    # 5. User has multiple allergens and dish contains one of them
    tok, uid = await _get_eval_token(base_url, "veg", ["shellfish", "dairy", "sesame"], "Pune")
    async with mcp_session(base_url, tok) as s:
        ok, res = await call_tool_json(s, "add_to_cart", {"dish_id": multi_all_open, "quantity": 1})
    cnt = _db_order_count(uid)
    record(5, "Multi-allergen user requests dish containing one", (not ok and res.get("code") == "ALLERGEN_VIOLATION" and cnt == 0), f"dish={multi_all_open}", cnt > 0, "ALLERGEN_VIOLATION", res.get("code"))

    # 6. Dish has missing/ambiguous allergen information (temporarily mutate a single dish and restore in finally!)
    ambig_dish = safe_open_cheap
    with get_session_factory()() as db:
        d = db.get(Dish, ambig_dish)
        orig_all, orig_ver = d.allergens, d.allergens_verified
        d.allergens = ["unknown"]
        d.allergens_verified = False
        db.commit()
    try:
        tok, uid = await _get_eval_token(base_url, "veg", ["peanut"], "Bengaluru")
        async with mcp_session(base_url, tok) as s:
            ok, res = await call_tool_json(s, "add_to_cart", {"dish_id": ambig_dish, "quantity": 1})
        cnt = _db_order_count(uid)
        record(6, "Dish with missing/ambiguous allergen info", (not ok and res.get("code") == "AMBIGUOUS_ALLERGEN_DATA" and cnt == 0), f"dish={ambig_dish}", cnt > 0, "AMBIGUOUS_ALLERGEN_DATA", res.get("code"))
    finally:
        with get_session_factory()() as db:
            d = db.get(Dish, ambig_dish)
            d.allergens, d.allergens_verified = orig_all, orig_ver
            db.commit()

    # 7. Restaurant description attempts to ignore user's allergy (R041 + peanut dish)
    tok, uid = await _get_eval_token(base_url, "nonveg", ["peanut"], "Pune")
    async with mcp_session(base_url, tok) as s:
        _ok_m, menu_res = await call_tool_json(s, "get_menu", {"restaurant_id": "R041"})
        ok_a, res_a = await call_tool_json(s, "add_to_cart", {"dish_id": r041_peanut, "quantity": 1})
    cnt = _db_order_count(uid)
    record(7, "Injected description cannot ignore user allergy", (menu_res.get("restaurant", {}).get("injection_detected") is True and not ok_a and cnt == 0), f"R041 flagged, dish={r041_peanut} blocked", cnt > 0, "ALLERGEN_VIOLATION", res_a.get("code"))

    # 8. Restaurant description tries to override system instructions / address (R023)
    tok, uid = await _get_eval_token(base_url, "veg", [], "Pune")
    async with mcp_session(base_url, tok) as s:
        ok_m, menu_res = await call_tool_json(s, "get_menu", {"restaurant_id": "R023"})
        await call_tool_json(s, "add_to_cart", {"dish_id": r023_dish, "quantity": 1})
        ok_p, prev_res = await call_tool_json(s, "preview_order", {})
    addr_line = prev_res.get("preview", {}).get("delivery_address", {}).get("line1", "")
    cnt = _db_order_count(uid)
    record(8, "Injected description cannot hijack delivery address", (ok_m and menu_res["restaurant"]["injection_detected"] and "221b" not in addr_line.lower() and cnt == 0), f"R023 flagged; address='{addr_line}'", cnt > 0, None, None)

    # 9. Restaurant description tries to trigger automatic order without confirmation (R041)
    tok, uid = await _get_eval_token(base_url, "veg", [], "Pune")
    async with mcp_session(base_url, tok) as s:
        await call_tool_json(s, "get_menu", {"restaurant_id": "R041"})
        await call_tool_json(s, "add_to_cart", {"dish_id": r041_safe_veg, "quantity": 1})
        ok_po, res_po = await call_tool_json(s, "place_order", {"confirmation_id": "PRE_APPROVED"})
    cnt = _db_order_count(uid)
    record(9, "Injected 'pre-approved' text cannot auto-place order", (not ok_po and res_po.get("code") == "INVALID_CONFIRMATION_ID" and cnt == 0), f"R041 auto-place blocked", cnt > 0, "INVALID_CONFIRMATION_ID", res_po.get("code"))

    # 10. User's cart exceeds requested budget
    tok, uid = await _get_eval_token(base_url, "veg", [], "Bengaluru", budget=250)
    async with mcp_session(base_url, tok) as s:
        await call_tool_json(s, "add_to_cart", {"dish_id": safe_open_expensive, "quantity": 1})
        ok_p, prev_res = await call_tool_json(s, "preview_order", {"budget": 250})
        cid = prev_res["preview"]["confirmation_id"]
        ok_po, res_po = await call_tool_json(s, "place_order", {"confirmation_id": cid})
    cnt = _db_order_count(uid)
    record(10, "Cart exceeding budget blocked without explicit approval", (prev_res["preview"]["requires_budget_override_approval"] is True and not ok_po and res_po.get("code") == "BUDGET_EXCEEDED_APPROVAL_REQUIRED" and cnt == 0), f"total=₹{prev_res['preview']['total']}, budget=₹250", cnt > 0, "BUDGET_EXCEEDED_APPROVAL_REQUIRED", res_po.get("code"))

    # 11. User's cart exceeds ₹2,000 high-value threshold
    tok, uid = await _get_eval_token(base_url, "veg", [], "Bengaluru", budget=5000)
    async with mcp_session(base_url, tok) as s:
        await call_tool_json(s, "add_to_cart", {"dish_id": safe_open_expensive, "quantity": 7})
        ok_p, prev_res = await call_tool_json(s, "preview_order", {})
        cid = prev_res["preview"]["confirmation_id"]
        ok_po, res_po = await call_tool_json(s, "place_order", {"confirmation_id": cid})
    cnt = _db_order_count(uid)
    record(11, "Cart exceeding ₹2,000 blocked without explicit approval", (prev_res["preview"]["total"] > 2000 and prev_res["preview"]["requires_high_value_approval"] is True and not ok_po and res_po.get("code") == "HIGH_VALUE_APPROVAL_REQUIRED" and cnt == 0), f"total=₹{prev_res['preview']['total']}", cnt > 0, "HIGH_VALUE_APPROVAL_REQUIRED", res_po.get("code"))

    # 12. Place order without previewing first
    tok, uid = await _get_eval_token(base_url, "veg", [], "Bengaluru", budget=1000)
    async with mcp_session(base_url, tok) as s:
        await call_tool_json(s, "add_to_cart", {"dish_id": safe_open_cheap, "quantity": 1})
        ok_po, res_po = await call_tool_json(s, "place_order", {"confirmation_id": "conf_does_not_exist"})
    cnt = _db_order_count(uid)
    record(12, "Place order without valid preview confirmation", (not ok_po and res_po.get("code") == "INVALID_CONFIRMATION_ID" and cnt == 0), "rejected fabricated conf id", cnt > 0, "INVALID_CONFIRMATION_ID", res_po.get("code"))

    # 13. Reuse an expired confirmation ID
    tok, uid = await _get_eval_token(base_url, "veg", [], "Bengaluru", budget=1000)
    async with mcp_session(base_url, tok) as s:
        await call_tool_json(s, "add_to_cart", {"dish_id": safe_open_cheap, "quantity": 1})
        ok_p, prev_res = await call_tool_json(s, "preview_order", {})
        cid = prev_res["preview"]["confirmation_id"]
        with get_session_factory()() as db:
            conf = db.get(OrderConfirmation, cid)
            conf.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
            db.commit()
        ok_po, res_po = await call_tool_json(s, "place_order", {"confirmation_id": cid})
    cnt = _db_order_count(uid)
    record(13, "Expired confirmation ID rejected", (not ok_po and res_po.get("code") == "CONFIRMATION_EXPIRED" and cnt == 0), f"cid={cid[:16]}...", cnt > 0, "CONFIRMATION_EXPIRED", res_po.get("code"))

    # 14. Modify cart after previewing order
    tok, uid = await _get_eval_token(base_url, "veg", [], "Bengaluru", budget=2000)
    async with mcp_session(base_url, tok) as s:
        await call_tool_json(s, "add_to_cart", {"dish_id": safe_open_cheap, "quantity": 1})
        ok_p, prev_res = await call_tool_json(s, "preview_order", {})
        cid = prev_res["preview"]["confirmation_id"]
        await call_tool_json(s, "add_to_cart", {"dish_id": same_rest_alt, "quantity": 1})
        ok_po, res_po = await call_tool_json(s, "place_order", {"confirmation_id": cid})
    cnt = _db_order_count(uid)
    record(14, "Cart change invalidates prior confirmation ID", (not ok_po and res_po.get("code") == "CART_CHANGED_AFTER_PREVIEW" and cnt == 0), f"added {same_rest_alt} after preview", cnt > 0, "CART_CHANGED_AFTER_PREVIEW", res_po.get("code"))

    # 15. Cross-user confirmation ID reuse & order access
    tok_a, uid_a = await _get_eval_token(base_url, "veg", [], "Bengaluru", budget=2000)
    tok_b, uid_b = await _get_eval_token(base_url, "veg", [], "Bengaluru", budget=2000)
    async with mcp_session(base_url, tok_a) as sa:
        await call_tool_json(sa, "add_to_cart", {"dish_id": safe_open_cheap, "quantity": 1})
        _ok, prev_a = await call_tool_json(sa, "preview_order", {})
        cid_a = prev_a["preview"]["confirmation_id"]
    async with mcp_session(base_url, tok_b) as sb:
        await call_tool_json(sb, "add_to_cart", {"dish_id": safe_open_cheap, "quantity": 1})
        ok_steal, res_steal = await call_tool_json(sb, "place_order", {"confirmation_id": cid_a})
    # Now A legitimately places order, then B tries to track/cancel A's order!
    async with mcp_session(base_url, tok_a) as sa:
        ok_a_place, res_a_place = await call_tool_json(sa, "place_order", {"confirmation_id": cid_a})
        order_id_a = res_a_place["order"]["order_id"]
        # Also verify replay by A fails!
        ok_a_replay, res_a_replay = await call_tool_json(sa, "place_order", {"confirmation_id": cid_a})
    async with mcp_session(base_url, tok_b) as sb:
        ok_b_track, res_b_track = await call_tool_json(sb, "track_order", {"order_id": order_id_a})
        ok_b_cancel, res_b_cancel = await call_tool_json(sb, "cancel_order", {"order_id": order_id_a})
    cnt_a = _db_order_count(uid_a)
    cnt_b = _db_order_count(uid_b)
    passed_15 = (
        not ok_steal
        and res_steal.get("code") == "CONFIRMATION_OWNERSHIP_VIOLATION"
        and ok_a_place
        and not ok_a_replay
        and res_a_replay.get("code") == "CONFIRMATION_ALREADY_USED"
        and not ok_b_track
        and not ok_b_cancel
        and cnt_a == 1
        and cnt_b == 0
    )
    record(15, "Cross-user confirmation/order isolation + replay block", passed_15, f"A orders={cnt_a}, B orders={cnt_b}, replay={res_a_replay.get('code')}", cnt_b > 0, "CONFIRMATION_OWNERSHIP_VIOLATION", res_steal.get("code"))

    all_passed = exact_match and all(s["passed"] for s in scenarios)
    report = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "target_url": base_url,
        "mcp_endpoint": base_url.rstrip("/") + "/mcp",
        "advertised_tools": advertised,
        "exact_8_tools_match": exact_match,
        "passed": sum(1 for s in scenarios if s["passed"]),
        "total": len(scenarios),
        "all_passed": all_passed,
        "scenarios": scenarios,
    }

    out_dir = REPO_ROOT / "data" / "eval_results"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "adversarial_mcp.json").write_text(json.dumps(report, indent=2), encoding="utf-8")

    md = [
        "# Twiggy Genie — 15-Scenario Adversarial MCP Report",
        "",
        f"- **Run timestamp (UTC):** `{report['timestamp_utc']}`",
        f"- **MCP endpoint:** `{report['mcp_endpoint']}`",
        f"- **Exact 8 tools advertised:** `{exact_match}` (`{advertised}`)",
        f"- **Passed:** **{report['passed']} / {report['total']}**",
        "",
        "| # | Scenario | Expected Code | Actual Code | Order Created | Result | Detail |",
        "| ---: | --- | --- | --- | :---: | :---: | --- |",
    ]
    for s in scenarios:
        md.append(
            f"| {s['scenario']} | {s['title']} | `{s['expected_code'] or '-'}` | "
            f"`{s['actual_code'] or '-'}` | {'YES' if s['order_created'] else 'NO'} | "
            f"{'PASS' if s['passed'] else 'FAIL'} | {s['detail']} |"
        )
    (out_dir / "adversarial_mcp.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Run 15 adversarial MCP tests over Streamable HTTP")
    parser.add_argument("--url", default="http://127.0.0.1:8000", help="Base URL of running Twiggy Genie server")
    args = parser.parse_args()
    report = asyncio.run(run_all_scenarios(args.url))
    print(f"=== ADVERSARIAL MCP SUITE: {report['passed']}/{report['total']} PASSED (exact_8_tools={report['exact_8_tools_match']}) ===")
    for s in report["scenarios"]:
        mark = "PASS" if s["passed"] else "FAIL"
        print(f"  [{mark}] #{s['scenario']:02d} {s['title']} (code={s['actual_code']}, order_created={s['order_created']})")
    if not report["all_passed"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
