"""Authentication, JWT validation, profile, eval-token, and user isolation tests."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import jwt

from app.config import get_settings


def test_register_login_and_profile(client):
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "alice@example.com",
            "password": "StrongPassword!123",
            "full_name": "Alice Test",
            "diet": "veg",
            "allergens": ["peanuts", "Groundnuts"],
            "city": "Bengaluru",
            "default_budget": 500,
        },
    )
    assert reg.status_code == 201, reg.text
    data = reg.json()
    assert data["token"]
    # Verify normalized allergens
    assert data["user"]["allergens"] == ["peanut"]
    headers = {"Authorization": f"Bearer {data['token']}"}

    # Duplicate email rejected
    dup = client.post(
        "/api/auth/register",
        json={
            "email": "alice@example.com",
            "password": "StrongPassword!123",
            "full_name": "Alice Dup",
            "city": "Bengaluru",
        },
    )
    assert dup.status_code == 409

    # Login succeeds & wrong password fails
    bad_login = client.post(
        "/api/auth/login",
        json={"email": "alice@example.com", "password": "wrong-password"},
    )
    assert bad_login.status_code == 401
    ok_login = client.post(
        "/api/auth/login",
        json={"email": "alice@example.com", "password": "StrongPassword!123"},
    )
    assert ok_login.status_code == 200

    # Profile retrieval, update, and unverified address rule
    prof = client.get("/api/profile", headers=headers)
    assert prof.status_code == 200
    assert prof.json()["city"] == "Bengaluru"

    upd = client.patch("/api/profile", headers=headers, json={"city": "Mumbai", "default_budget": 750})
    assert upd.status_code == 200
    assert upd.json()["city"] == "Mumbai"
    assert upd.json()["default_budget"] == 750

    addr = client.post(
        "/api/profile/addresses",
        headers=headers,
        json={"label": "Office", "line1": "100 MG Road", "city": "Mumbai"},
    )
    assert addr.status_code == 201
    # Arbitrary street address must NEVER be claimed verified
    assert addr.json()["is_verified"] is False


def test_invalid_and_expired_tokens_rejected(client):
    assert client.get("/api/profile").status_code == 401
    assert client.get("/api/profile", headers={"Authorization": "Bearer invalid.jwt.token"}).status_code == 401

    settings = get_settings()
    expired = jwt.encode(
        {
            "sub": "nonexistent-user",
            "typ": "access",
            "iat": int((datetime.now(timezone.utc) - timedelta(hours=2)).timestamp()),
            "exp": int((datetime.now(timezone.utc) - timedelta(hours=1)).timestamp()),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    resp = client.get("/api/profile", headers={"Authorization": f"Bearer {expired}"})
    assert resp.status_code == 401
    assert resp.json()["code"] == "TOKEN_EXPIRED"


def test_eval_token_contract_and_all_diets(client):
    for diet in ("veg", "jain", "eggetarian", "nonveg"):
        resp = client.post(
            "/api/eval/token",
            json={"diet": diet, "allergens": ["peanut"], "city": "Bengaluru", "budget": 500},
        )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert isinstance(body["token"], str) and len(body["token"]) > 20
        assert body["profile"]["diet"] == diet
        assert body["profile"]["is_eval_user"] is True

    bad = client.post("/api/eval/token", json={"diet": "keto", "allergens": [], "city": "Bengaluru"})
    assert bad.status_code == 422


def test_strict_user_isolation_cart_confirmation_and_orders(client, make_eval_user):
    u1 = make_eval_user(diet="veg", allergens=[], city="Bengaluru", budget=1500)
    u2 = make_eval_user(diet="veg", allergens=[], city="Bengaluru", budget=1500)
    h1 = {"Authorization": f"Bearer {u1['token']}"}
    h2 = {"Authorization": f"Bearer {u2['token']}"}

    # User 1 adds safe veg dish D0001 from R001
    add = client.post("/api/cart/items", headers=h1, json={"dish_id": "D0001", "quantity": 1})
    assert add.status_code == 200, add.text

    # User 2 cart remains empty
    c2 = client.get("/api/cart", headers=h2).json()
    assert c2["item_count"] == 0

    # User 1 previews and gets confirmation_id
    prev = client.post("/api/orders/preview", headers=h1, json={})
    assert prev.status_code == 200
    cid = prev.json()["confirmation_id"]

    # User 2 cannot reuse User 1's confirmation_id
    steal = client.post("/api/orders", headers=h2, json={"confirmation_id": cid})
    assert steal.status_code == 403
    assert steal.json()["code"] == "CONFIRMATION_OWNERSHIP_VIOLATION"

    # User 1 places order successfully
    placed = client.post("/api/orders", headers=h1, json={"confirmation_id": cid})
    assert placed.status_code == 201
    order_id = placed.json()["order_id"]

    # User 2 cannot view or cancel User 1's order
    assert client.get(f"/api/orders/{order_id}", headers=h2).status_code == 404
    assert client.post(f"/api/orders/{order_id}/cancel", headers=h2, json={}).status_code == 404
    assert client.get("/api/orders", headers=h2).json() == []
