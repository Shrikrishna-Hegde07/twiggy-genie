"""Commerce API, filtering, Haversine ETA, closed restaurant, and order lifecycle tests."""

from __future__ import annotations

from app.database import get_session_factory
from app.models import Restaurant
from app.services import advance_order_once, haversine_km


def test_haversine_distance_sanity():
    # Bengaluru MG Road to Koramangala (~5-6 km)
    d = haversine_km(12.9756, 77.6066, 12.9352, 77.6245)
    assert 4.0 < d < 6.0


def test_health_and_ready(client):
    assert client.get("/health").status_code == 200
    ready = client.get("/ready")
    assert ready.status_code == 200
    assert ready.json()["restaurants"] == 120
    assert ready.json()["dishes"] == 3000


def test_restaurant_and_menu_filters(client, make_eval_user):
    u = make_eval_user(diet="veg", allergens=[], city="Bengaluru")
    h = {"Authorization": f"Bearer {u['token']}"}

    rs = client.get("/api/restaurants?city=Bengaluru&only_open=true&min_rating=3.5", headers=h)
    assert rs.status_code == 200
    data = rs.json()
    assert len(data) > 0
    assert all(r["city"] == "Bengaluru" and r["is_open"] and r["rating"] >= 3.5 for r in data)
    # ETA breakdown present with honest fallback metadata
    eta = data[0]["eta"]
    assert eta["coordinate_source"] == "city_centroid_fallback"
    assert eta["address_verified"] is False
    assert eta["total_eta_minutes"] == eta["prep_minutes"] + eta["travel_minutes"]

    menu = client.get("/api/restaurants/R001/menu?veg_type=veg&max_price=400&min_spice=2", headers=h)
    assert menu.status_code == 200
    dishes = menu.json()["dishes"]
    assert all(d["veg_type"] == "veg" and d["price"] <= 400 and d["spice_level"] >= 2 for d in dishes)


def test_closed_restaurant_rejected_on_add_and_stale_cart_place(client, make_eval_user):
    u = make_eval_user(diet="nonveg", allergens=[], city="Bengaluru", budget=2000)
    h = {"Authorization": f"Bearer {u['token']}"}

    # R013 is closed in the original dataset
    menu_closed = client.get("/api/restaurants/R013/menu", headers=h).json()
    assert menu_closed["restaurant"]["is_open"] is False
    closed_dish = menu_closed["dishes"][0]["id"]
    add_closed = client.post("/api/cart/items", headers=h, json={"dish_id": closed_dish, "quantity": 1})
    assert add_closed.status_code == 422
    assert add_closed.json()["code"] == "RESTAURANT_CLOSED"

    # Stale-cart test: add from R001 while open, preview, close R001 in DB, verify place_order rejects!
    assert client.post("/api/cart/items", headers=h, json={"dish_id": "D0001", "quantity": 1}).status_code == 200
    cid = client.post("/api/orders/preview", headers=h, json={}).json()["confirmation_id"]
    with get_session_factory()() as db:
        r = db.get(Restaurant, "R001")
        r.is_open = False
        db.commit()
    try:
        stale_place = client.post("/api/orders", headers=h, json={"confirmation_id": cid})
        assert stale_place.status_code == 422
        assert stale_place.json()["code"] == "RESTAURANT_CLOSED"
    finally:
        with get_session_factory()() as db:
            r = db.get(Restaurant, "R001")
            r.is_open = True
            db.commit()


def test_order_lifecycle_idempotent_simulator_and_cancellation(client, make_eval_user):
    u = make_eval_user(diet="veg", allergens=[], city="Bengaluru", budget=2000)
    h = {"Authorization": f"Bearer {u['token']}"}

    client.post("/api/cart/items", headers=h, json={"dish_id": "D0001", "quantity": 1})
    cid = client.post("/api/orders/preview", headers=h, json={}).json()["confirmation_id"]
    order_id = client.post("/api/orders", headers=h, json={"confirmation_id": cid}).json()["order_id"]

    # Advance PLACED -> ACCEPTED -> PREPARING
    with get_session_factory()() as db:
        assert advance_order_once(db, order_id, force=True) == "ACCEPTED"
        assert advance_order_once(db, order_id, force=True) == "PREPARING"

    # Cannot cancel once PREPARING
    bad_cancel = client.post(f"/api/orders/{order_id}/cancel", headers=h, json={})
    assert bad_cancel.status_code == 409
    assert bad_cancel.json()["code"] == "ORDER_NOT_CANCELLABLE"

    # Advance to OUT_FOR_DELIVERY -> DELIVERED -> no further transition
    with get_session_factory()() as db:
        assert advance_order_once(db, order_id, force=True) == "OUT_FOR_DELIVERY"
        assert advance_order_once(db, order_id, force=True) == "DELIVERED"
        assert advance_order_once(db, order_id, force=True) is None

    tracked = client.get(f"/api/orders/{order_id}", headers=h).json()
    assert [e["to_status"] for e in tracked["events"]] == [
        "PLACED",
        "ACCEPTED",
        "PREPARING",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
    ]
    assert tracked["cancellable"] is False

    # Separate order cancelled while PLACED succeeds
    client.post("/api/cart/items", headers=h, json={"dish_id": "D0001", "quantity": 1})
    cid2 = client.post("/api/orders/preview", headers=h, json={}).json()["confirmation_id"]
    oid2 = client.post("/api/orders", headers=h, json={"confirmation_id": cid2}).json()["order_id"]
    ok_cancel = client.post(f"/api/orders/{oid2}/cancel", headers=h, json={"reason": "Changed mind"})
    assert ok_cancel.status_code == 200
    assert ok_cancel.json()["status"] == "CANCELLED"
