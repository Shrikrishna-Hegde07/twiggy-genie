"""Integration hardening tests verifying API parity, security fixes, and manual↔Genie shared cart."""

from __future__ import annotations

import json
import uuid

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config.settings import Settings


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_health_and_readiness_endpoints(client: TestClient):
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"
    assert len(h.json()["mcp_tools"]) == 8

    r = client.get("/ready")
    assert r.status_code == 200
    assert r.json()["ready"] if "ready" in r.json() else r.json()["seeded"] is True
    assert r.json()["restaurants"] == 120
    assert r.json()["dishes"] == 3000


def test_production_rejects_default_jwt_secret():
    with pytest.raises(ValidationError):
        Settings(
            environment="production",
            jwt_secret_key="dev-only-insecure-secret-change-me-in-production-32bytes",
        )
    # Strong secret passes
    ok = Settings(
        environment="production",
        jwt_secret_key="S" * 48,
    )
    assert ok.is_production is True


def test_image_upload_blocked_for_eval_user(client: TestClient, make_eval_user):
    token = make_eval_user(diet="veg", city="Bengaluru", budget=500)["token"]
    # Minimal valid PNG header
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    resp = client.post(
        "/api/restaurants/R001/image",
        headers=_auth(token),
        files={"file": ("test.png", png_bytes, "image/png")},
    )
    assert resp.status_code == 403, resp.text
    assert resp.json()["code"] == "IMAGE_UPLOAD_FORBIDDEN"


def test_restaurant_and_menu_filter_parity(client: TestClient, make_eval_user):
    token = make_eval_user(diet="veg", allergens=["peanut"], city="Bengaluru", budget=800)["token"]
    headers = _auth(token)

    rests = client.get(
        "/api/restaurants",
        headers=headers,
        params={
            "city": "Bengaluru",
            "only_open": "true",
            "min_rating": 4.0,
            "max_price_band": 3,
            "max_eta_minutes": 60,
            "respect_user_constraints": "true",
            "limit": 20,
        },
    )
    assert rests.status_code == 200, rests.text
    rows = rests.json()
    assert rows, "Expected matching open Bengaluru restaurants"
    for r in rows:
        assert r["is_open"] is True
        assert r["rating"] >= 4.0
        assert r["price_band"] <= 3
        assert r["eta"]["total_eta_minutes"] <= 60
        assert r["compatible_dish_count"] >= 1

    rid = rows[0]["id"]
    menu = client.get(
        f"/api/restaurants/{rid}/menu",
        headers=headers,
        params={
            "veg_type": "veg",
            "max_price": 400,
            "max_spice": 4,
            "exclude_allergens": "peanut,shellfish",
            "only_compatible": "true",
        },
    )
    assert menu.status_code == 200, menu.text
    data = menu.json()
    for d in data["dishes"]:
        assert d["veg_type"] == "veg"
        assert d["price"] <= 400
        assert d["spice_level"] <= 4
        assert d["diet_compatible"] is True
        assert d["allergen_safe"] is True
        assert d["is_available"] is True


def test_profile_full_name_and_address_area_pincode_crud(client: TestClient):
    email = f"int-{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "StrongPassword!123",
            "full_name": "Integration Tester",
            "diet": "veg",
            "allergens": ["peanut"],
            "city": "Bengaluru",
            "default_budget": 600,
        },
    )
    assert reg.status_code == 201, reg.text
    tok = reg.json()["token"]
    headers = _auth(tok)

    upd = client.patch(
        "/api/profile",
        headers=headers,
        json={"full_name": "Updated Tester Name", "default_budget": 900},
    )
    assert upd.status_code == 200, upd.text
    assert upd.json()["full_name"] == "Updated Tester Name"
    assert upd.json()["default_budget"] == 900

    addr = client.post(
        "/api/profile/addresses",
        headers=headers,
        json={
            "label": "Work",
            "line1": "12 MG Road",
            "area": "Ashok Nagar",
            "city": "Bengaluru",
            "pincode": "560001",
            "is_default": True,
        },
    )
    assert addr.status_code == 201, addr.text
    addr_data = addr.json()
    assert addr_data["area"] == "Ashok Nagar"
    assert addr_data["pincode"] == "560001"
    assert addr_data["is_verified"] is False

    listed = client.get("/api/profile/addresses", headers=headers)
    assert listed.status_code == 200
    assert any(a["id"] == addr_data["id"] for a in listed.json())

    deleted = client.delete(f"/api/profile/addresses/{addr_data['id']}", headers=headers)
    assert deleted.status_code == 204
    listed_after = client.get("/api/profile/addresses", headers=headers)
    assert all(a["id"] != addr_data["id"] for a in listed_after.json())


def test_shared_cart_sync_between_manual_rest_and_genie_mcp(client: TestClient, make_eval_user):
    tok = make_eval_user(diet="veg", allergens=[], city="Bengaluru", budget=1000)["token"]
    headers = _auth(tok)

    # 1. Pick a safe open dish and add MANUALLY via REST /api/cart/items
    rests = client.get("/api/restaurants", headers=headers, params={"city": "Bengaluru", "only_open": "true"})
    assert rests.status_code == 200
    chosen = None
    for r in rests.json():
        m = client.get(f"/api/restaurants/{r['id']}/menu", headers=headers, params={"only_compatible": "true"})
        if m.status_code == 200 and m.json()["dishes"]:
            chosen = m.json()["dishes"][0]
            break
    assert chosen is not None

    manual_add = client.post(
        "/api/cart/items",
        headers=headers,
        json={"dish_id": chosen["id"], "quantity": 1, "mode": "add"},
    )
    assert manual_add.status_code == 200, manual_add.text
    v1 = manual_add.json()["version"]

    # 2. Ask Genie "view my cart" -> MUST see exact item added manually via REST
    chat_view = client.post(
        "/api/chat/stream",
        headers=headers,
        json={"message": "view my cart"},
    )
    assert chat_view.status_code == 200, chat_view.text
    assert chosen["id"] in chat_view.text
    assert chosen["name"] in chat_view.text

    # 3. Ask Genie "make it two" -> MUST mutate the SAME backend cart via MCP add_to_cart
    conv_id = None
    for line in chat_view.text.splitlines():
        if line.startswith("data: "):
            parsed = json.loads(line[6:])
            if "conversation_id" in parsed:
                conv_id = parsed["conversation_id"]
                break
    assert conv_id

    chat_qty = client.post(
        "/api/chat/stream",
        headers=headers,
        json={"conversation_id": conv_id, "message": "make it two"},
    )
    assert chat_qty.status_code == 200, chat_qty.text

    # 4. Read manual REST /api/cart -> quantity MUST now be 2 and cart version bumped
    cart_after = client.get("/api/cart", headers=headers)
    assert cart_after.status_code == 200
    body = cart_after.json()
    assert body["version"] > v1
    assert len(body["items"]) == 1
    assert body["items"][0]["dish_id"] == chosen["id"]
    assert body["items"][0]["quantity"] == 2
