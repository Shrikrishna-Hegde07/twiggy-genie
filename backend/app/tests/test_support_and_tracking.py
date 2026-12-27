"""Comprehensive tests for Help & Support tickets, ownership, refunds, Genie support help, and SSE order tracking."""

from __future__ import annotations

import json

from fastapi.testclient import TestClient

from app.core import ConflictError
from app.database import get_session_factory
from app.services.support_service import SupportService


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _place_sample_order(client: TestClient, token: str, city: str = "Bengaluru") -> dict:
    headers = _auth(token)
    rests = client.get(
        "/api/restaurants",
        headers=headers,
        params={"city": city, "only_open": "true", "limit": 20},
    )
    assert rests.status_code == 200, rests.text
    for rest in rests.json():
        menu = client.get(f"/api/restaurants/{rest['id']}/menu", headers=headers)
        assert menu.status_code == 200
        safe_dishes = [
            d
            for d in menu.json()["dishes"]
            if d["is_available"] and d["diet_compatible"] and d["allergen_safe"] and d["price"] <= 400
        ]
        if not safe_dishes:
            continue
        dish = safe_dishes[0]
        add = client.post(
            "/api/cart/items",
            headers=headers,
            json={"dish_id": dish["id"], "quantity": 1, "mode": "add"},
        )
        if add.status_code != 200:
            continue
        prev = client.post("/api/orders/preview", headers=headers, json={})
        if prev.status_code != 200:
            client.delete("/api/cart", headers=headers)
            continue
        cid = prev.json()["confirmation_id"]
        placed = client.post(
            "/api/orders",
            headers=headers,
            json={"confirmation_id": cid, "high_value_confirmed": False, "budget_override_confirmed": False},
        )
        assert placed.status_code == 201, placed.text
        return placed.json()
    raise AssertionError(f"Could not find a safe open dish to order in {city}")


def test_support_ticket_create_list_get_and_refund_honesty(client: TestClient, make_eval_user):
    token = make_eval_user(diet="veg", allergens=[], city="Bengaluru", budget=1000)["token"]
    order = _place_sample_order(client, token)

    resp = client.post(
        "/api/support/tickets",
        headers=_auth(token),
        json={
            "order_id": order["order_id"],
            "issue_category": "MISSING_ITEMS",
            "request_type": "REFUND_INVESTIGATION",
            "description": "One item from my order was missing when the package arrived.",
            "requested_refund_amount": min(100, int(order["total"])),
        },
    )
    assert resp.status_code == 201, resp.text
    ticket = resp.json()
    assert ticket["ticket_id"].startswith("TKT-")
    assert ticket["order_id"] == order["order_id"]
    assert ticket["status"] == "SUBMITTED"
    assert ticket["payment_refund_verified"] is False
    assert ticket["simulated_resolution"] is True
    assert "No real payment transfer" in ticket["refund_disclosure"]
    assert len(ticket["events"]) == 1
    assert ticket["events"][0]["to_status"] == "SUBMITTED"

    listed = client.get("/api/support/tickets", headers=_auth(token))
    assert listed.status_code == 200
    assert any(t["ticket_id"] == ticket["ticket_id"] for t in listed.json())

    fetched = client.get(f"/api/support/tickets/{ticket['ticket_id']}", headers=_auth(token))
    assert fetched.status_code == 200
    assert fetched.json()["ticket_id"] == ticket["ticket_id"]


def test_support_ticket_replacement_request_and_refund_cap(client: TestClient, make_eval_user):
    token = make_eval_user(diet="veg", allergens=[], city="Bengaluru", budget=1000)["token"]
    order = _place_sample_order(client, token)

    # Exceeding order total must be rejected by backend
    over = client.post(
        "/api/support/tickets",
        headers=_auth(token),
        json={
            "order_id": order["order_id"],
            "issue_category": "POOR_QUALITY",
            "request_type": "REFUND_INVESTIGATION",
            "description": "Requesting way more than the order total to test cap validation.",
            "requested_refund_amount": int(order["total"]) + 500,
        },
    )
    assert over.status_code in (400, 422), over.text
    assert "REFUND_EXCEEDS_ORDER_TOTAL" in over.text

    # Valid replacement request without refund amount
    repl = client.post(
        "/api/support/tickets",
        headers=_auth(token),
        json={
            "order_id": order["order_id"],
            "issue_category": "INCORRECT_ITEMS",
            "request_type": "REPLACEMENT_REQUEST",
            "description": "Received a different curry than what was ordered in this bag.",
        },
    )
    assert repl.status_code == 201, repl.text
    assert repl.json()["request_type"] == "REPLACEMENT_REQUEST"
    assert repl.json()["requested_refund_amount"] is None
    assert repl.json()["status"] == "SUBMITTED"


def test_support_ticket_ownership_invalid_order_and_unauth(client: TestClient, make_eval_user):
    # Unauthenticated requests rejected
    assert client.get("/api/support/tickets").status_code == 401
    assert (
        client.post(
            "/api/support/tickets",
            json={
                "order_id": "ORD-FAKE0001",
                "issue_category": "OTHER",
                "request_type": "REFUND_INVESTIGATION",
                "description": "Unauthorized submission attempt without bearer token.",
            },
        ).status_code
        == 401
    )

    user_a = make_eval_user(diet="veg", city="Bengaluru", budget=1000)["token"]
    user_b = make_eval_user(diet="veg", city="Bengaluru", budget=1000)["token"]
    order_a = _place_sample_order(client, user_a)

    # Invalid order ID
    invalid = client.post(
        "/api/support/tickets",
        headers=_auth(user_a),
        json={
            "order_id": "ORD-DOESNOTEXIST",
            "issue_category": "NOT_DELIVERED",
            "request_type": "REFUND_INVESTIGATION",
            "description": "Testing rejection of nonexistent order ID reference.",
        },
    )
    assert invalid.status_code == 404, invalid.text

    # User B cannot submit a ticket against User A's order
    cross_create = client.post(
        "/api/support/tickets",
        headers=_auth(user_b),
        json={
            "order_id": order_a["order_id"],
            "issue_category": "DAMAGED_PACKAGING",
            "request_type": "DAMAGED_ITEM_ASSISTANCE",
            "description": "Attempting to file support ticket on another user's order.",
        },
    )
    assert cross_create.status_code == 404, cross_create.text

    # User A creates legitimate ticket
    created = client.post(
        "/api/support/tickets",
        headers=_auth(user_a),
        json={
            "order_id": order_a["order_id"],
            "issue_category": "DAMAGED_PACKAGING",
            "request_type": "DAMAGED_ITEM_ASSISTANCE",
            "description": "Container lid was cracked and gravy leaked in the bag.",
        },
    )
    assert created.status_code == 201
    tid = created.json()["ticket_id"]

    # User B cannot view, list, or edit User A's ticket
    assert client.get(f"/api/support/tickets/{tid}", headers=_auth(user_b)).status_code == 404
    assert all(t["ticket_id"] != tid for t in client.get("/api/support/tickets", headers=_auth(user_b)).json())
    assert (
        client.patch(
            f"/api/support/tickets/{tid}",
            headers=_auth(user_b),
            json={"description": "Trying to overwrite another user's support ticket."},
        ).status_code
        == 404
    )


def test_support_duplicate_prevention_self_approval_block_and_transitions(client: TestClient, make_eval_user):
    token = make_eval_user(diet="veg", city="Bengaluru", budget=1000)["token"]
    order = _place_sample_order(client, token)

    payload = {
        "order_id": order["order_id"],
        "issue_category": "DELAYED_DELIVERY",
        "request_type": "REFUND_INVESTIGATION",
        "description": "Order arrived much later than the estimated delivery window.",
        "requested_refund_amount": 50,
    }
    first = client.post("/api/support/tickets", headers=_auth(token), json=payload)
    assert first.status_code == 201, first.text
    tid = first.json()["ticket_id"]

    # Duplicate active ticket for same (user, order, issue_category) -> 409
    dup = client.post("/api/support/tickets", headers=_auth(token), json=payload)
    assert dup.status_code == 409, dup.text
    assert "DUPLICATE_SUPPORT_TICKET" in dup.text

    # Customer cannot self-approve, reject, or move to UNDER_REVIEW
    for forbidden_status in ("UNDER_REVIEW", "APPROVED", "REJECTED"):
        attempt = client.patch(
            f"/api/support/tickets/{tid}",
            headers=_auth(token),
            json={"status": forbidden_status},
        )
        assert attempt.status_code == 403, f"{forbidden_status}: {attempt.text}"
        assert "SUPPORT_SELF_APPROVAL_FORBIDDEN" in attempt.text

    # Customer CAN add extra context to an open ticket
    edited = client.patch(
        f"/api/support/tickets/{tid}",
        headers=_auth(token),
        json={"description": "Updated context: rider reached 35 minutes past the original ETA."},
    )
    assert edited.status_code == 200
    assert "35 minutes" in edited.json()["description"]

    # Reviewer service transitions: SUBMITTED -> UNDER_REVIEW -> APPROVED -> RESOLVED
    with get_session_factory()() as db:
        svc = SupportService(db)
        # Invalid jump SUBMITTED -> APPROVED must fail (must pass through UNDER_REVIEW first)
        try:
            svc.transition_status(tid, new_status="APPROVED")
            raise AssertionError("Expected ConflictError for SUBMITTED -> APPROVED")
        except ConflictError as exc:
            assert exc.code == "INVALID_TICKET_TRANSITION"

        t1 = svc.transition_status(tid, new_status="UNDER_REVIEW", note="Reviewer picked up ticket.")
        assert t1.status == "UNDER_REVIEW"
        assert t1.payment_refund_verified is False

        t2 = svc.transition_status(
            tid,
            new_status="APPROVED",
            resolution_notes="Simulated goodwill refund credit approved (demo mode).",
        )
        assert t2.status == "APPROVED"
        assert t2.payment_refund_verified is False
        assert t2.simulated_resolution is True

        t3 = svc.transition_status(tid, new_status="RESOLVED", note="Marked resolved.")
        assert t3.status == "RESOLVED"
        assert t3.resolved_at is not None
        assert len(t3.events) == 4

    # Resolved ticket cannot be edited by customer
    after_close = client.patch(
        f"/api/support/tickets/{tid}",
        headers=_auth(token),
        json={"description": "Trying to edit an already resolved support ticket."},
    )
    assert after_close.status_code == 409


def test_genie_support_help_categorizes_and_never_auto_submits_or_approves(client: TestClient, make_eval_user):
    token = make_eval_user(diet="veg", city="Bengaluru", budget=1000)["token"]
    order = _place_sample_order(client, token)

    resp = client.post(
        "/api/chat/stream",
        headers=_auth(token),
        json={"message": "My order is missing one item and I want a refund."},
    )
    assert resp.status_code == 200, resp.text
    events = []
    cur_event = None
    for line in resp.text.splitlines():
        if line.startswith("event: "):
            cur_event = line[len("event: "):].strip()
        elif line.startswith("data: ") and cur_event:
            events.append((cur_event, json.loads(line[len("data: "):])))
            cur_event = None

    tools_called = [d["tool"] for e, d in events if e == "tool_result"]
    assert "track_order" in tools_called

    payloads = [d for e, d in events if e == "ui_payload"]
    drafts = [p["support_draft"] for p in payloads if "support_draft" in p]
    assert len(drafts) == 1
    assert drafts[0]["order_id"] == order["order_id"]
    assert drafts[0]["issue_category"] == "MISSING_ITEMS"

    done = [d for e, d in events if e == "done"][0]
    assert "cannot" in done["reply"].lower()
    assert "no real payment transfer" in done["reply"].lower()

    # Must NEVER auto-create a support ticket without explicit user submission
    tickets = client.get("/api/support/tickets", headers=_auth(token))
    assert tickets.status_code == 200
    assert tickets.json() == []


def test_order_sse_stream_ownership_and_emits_persisted_state(client: TestClient, make_eval_user):
    user_a = make_eval_user(diet="veg", city="Bengaluru", budget=1000)["token"]
    user_b = make_eval_user(diet="veg", city="Bengaluru", budget=1000)["token"]
    order_a = _place_sample_order(client, user_a)

    # User B cannot stream User A's order
    forbidden = client.get(f"/api/orders/{order_a['order_id']}/stream", headers=_auth(user_b))
    assert forbidden.status_code == 404

    # Cancel order so SSE emits initial terminal event and closes immediately (fast, deterministic test)
    cancelled = client.post(f"/api/orders/{order_a['order_id']}/cancel", headers=_auth(user_a), json={})
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELLED"

    sse = client.get(f"/api/orders/{order_a['order_id']}/stream", headers=_auth(user_a))
    assert sse.status_code == 200
    assert "text/event-stream" in sse.headers["content-type"]
    lines = sse.text.splitlines()
    assert any(line == "event: order" for line in lines)
    data_line = next(line for line in lines if line.startswith("data: "))
    snapshot = json.loads(data_line[len("data: "):])
    assert snapshot["order_id"] == order_a["order_id"]
    assert snapshot["status"] == "CANCELLED"
    assert len(snapshot["events"]) >= 2
