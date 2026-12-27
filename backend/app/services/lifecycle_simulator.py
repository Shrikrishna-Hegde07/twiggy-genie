"""Background order lifecycle simulator with optimistic locking and idempotency.

Advances valid orders through:
    PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED

Every transition uses:
1. Conditional UPDATE ... WHERE id=:id AND status=:expected AND version=:ver
2. UniqueConstraint(order_id, to_status) on order_events
So concurrent simulator ticks or multiple workers cannot double-advance an order.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import timedelta

from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import NEXT_SIMULATED_STATUS, get_settings
from app.database import ensure_utc, get_session_factory, utc_now
from app.models import Order, OrderEvent
from app.repositories import OrderRepository

logger = logging.getLogger("twiggy.simulator")


def advance_order_once(
    db: Session,
    order_id: str,
    *,
    force: bool = False,
    min_age_seconds: int | None = None,
    actor: str = "simulator",
) -> str | None:
    """Attempt a single idempotent lifecycle transition. Returns new status or None."""
    order = db.get(Order, order_id)
    if order is None:
        return None
    next_status = NEXT_SIMULATED_STATUS.get(order.status)
    if next_status is None:
        return None

    now = utc_now()
    if not force:
        threshold = (
            min_age_seconds
            if min_age_seconds is not None
            else get_settings().order_simulator_interval_seconds
        )
        last_update = ensure_utc(order.status_updated_at) or now
        if now - last_update < timedelta(seconds=threshold):
            return None

    prev_status = order.status
    prev_version = order.version
    try:
        res = db.execute(
            update(Order)
            .where(
                Order.id == order.id,
                Order.status == prev_status,
                Order.version == prev_version,
            )
            .values(
                status=next_status,
                version=prev_version + 1,
                status_updated_at=now,
                updated_at=now,
            )
            .execution_options(synchronize_session=False)
        )
        if res.rowcount != 1:
            db.rollback()
            return None

        db.add(
            OrderEvent(
                order_id=order.id,
                from_status=prev_status,
                to_status=next_status,
                actor=actor,
                note=f"Automated transition from {prev_status} to {next_status}.",
                created_at=now,
            )
        )
        db.commit()
        return next_status
    except IntegrityError:
        db.rollback()
        return None


def advance_due_orders_for_user(
    db: Session,
    user_id: str,
    order_id: str | None = None,
) -> int:
    """Catch up elapsed lifecycle transitions strictly from persisted timestamps.

    Keeps order progression accurate on stateless/scale-to-zero hosts (e.g. Vercel
    Fluid Compute or sleeping Render Free instances) where background loops pause.
    """
    settings = get_settings()
    if not settings.order_simulator_enabled:
        return 0
    threshold = int(settings.order_simulator_interval_seconds)
    if order_id:
        targets = [order_id.strip().upper()]
    else:
        rows = OrderRepository(db).list_owned_orders(user_id)
        targets = [o.id for o in rows if o.status in NEXT_SIMULATED_STATUS]

    total_steps = 0
    for oid in targets:
        for _ in range(len(NEXT_SIMULATED_STATUS)):
            advanced = advance_order_once(
                db, oid, force=False, min_age_seconds=threshold, actor="simulator"
            )
            if advanced is None:
                break
            total_steps += 1
    return total_steps


def tick_simulator_once() -> int:
    """Scan active orders and advance eligible ones by at most one step."""
    advanced = 0
    with get_session_factory()() as db:
        repo = OrderRepository(db)
        active = repo.list_active_orders(limit=200)
        order_ids = [o.id for o in active]

    for oid in order_ids:
        with get_session_factory()() as db:
            new_status = advance_order_once(db, oid)
            if new_status is not None:
                advanced += 1
                logger.debug("Order %s advanced to %s", oid, new_status)
    return advanced


async def simulator_loop(stop_event: asyncio.Event) -> None:
    """Async background loop stopped cleanly via stop_event."""
    settings = get_settings()
    interval = max(2, min(settings.order_simulator_interval_seconds, 15))
    logger.info("Order lifecycle simulator started (stage interval=%ss)", settings.order_simulator_interval_seconds)
    while not stop_event.is_set():
        try:
            await asyncio.to_thread(tick_simulator_once)
        except Exception as exc:
            logger.warning("Order simulator tick error: %s", exc)
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=interval)
        except TimeoutError:
            continue
    logger.info("Order lifecycle simulator stopped.")
