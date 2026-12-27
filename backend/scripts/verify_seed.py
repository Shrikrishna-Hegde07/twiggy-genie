"""Seed verification command checking counts, IDs, relationships, and field integrity."""

from __future__ import annotations

import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import func, select  # noqa: E402

from app.config import SUPPORTED_CITIES, get_settings  # noqa: E402
from app.database import get_session_factory  # noqa: E402
from app.models import Dish, Restaurant  # noqa: E402


def verify_seed(dataset_dir: Path | None = None) -> dict:
    source_dir = dataset_dir or get_settings().resolved_dataset_dir
    expected_r = json.loads((source_dir / "restaurants.json").read_text(encoding="utf-8"))
    expected_d = json.loads((source_dir / "dishes.json").read_text(encoding="utf-8"))

    errors: list[str] = []
    with get_session_factory()() as db:
        r_count = db.scalar(select(func.count(Restaurant.id))) or 0
        d_count = db.scalar(select(func.count(Dish.id))) or 0

        restaurants = db.scalars(select(Restaurant)).all()
        dishes = db.scalars(select(Dish)).all()

        db_r_ids = {r.id for r in restaurants}
        db_d_ids = {d.id for d in dishes}
        exp_r_ids = {r["id"] for r in expected_r}
        exp_d_ids = {d["id"] for d in expected_d}

        if r_count != 120:
            errors.append(f"Expected 120 restaurants, found {r_count}")
        if d_count != 3000:
            errors.append(f"Expected 3000 dishes, found {d_count}")
        if db_r_ids != exp_r_ids:
            errors.append(f"Restaurant ID mismatch: missing={exp_r_ids - db_r_ids}, extra={db_r_ids - exp_r_ids}")
        if db_d_ids != exp_d_ids:
            errors.append(f"Dish ID mismatch: missing_count={len(exp_d_ids - db_d_ids)}, extra_count={len(db_d_ids - exp_d_ids)}")

        cities = sorted({r.city for r in restaurants})
        if set(cities) != set(SUPPORTED_CITIES):
            errors.append(f"Cities mismatch: got {cities}, expected {sorted(SUPPORTED_CITIES)}")

        # FK integrity and counts per restaurant
        counts_per_r: dict[str, int] = {}
        orphan_dishes = []
        null_allergens = 0
        missing_fields = 0
        for d in dishes:
            if d.restaurant_id not in db_r_ids:
                orphan_dishes.append(d.id)
            counts_per_r[d.restaurant_id] = counts_per_r.get(d.restaurant_id, 0) + 1
            if d.allergens is None or not d.allergens_verified:
                null_allergens += 1
            if not d.name or d.price <= 0 or d.prep_minutes <= 0:
                missing_fields += 1

        if orphan_dishes:
            errors.append(f"Found orphan dishes: {orphan_dishes[:10]}")
        bad_counts = {rid: cnt for rid, cnt in counts_per_r.items() if cnt != 25}
        if bad_counts:
            errors.append(f"Restaurants without exactly 25 dishes: {bad_counts}")
        if missing_fields:
            errors.append(f"Dishes with missing/invalid required fields: {missing_fields}")

        # Verify R001 and D0001 exist faithfully
        r001 = db.get(Restaurant, "R001")
        d0001 = db.get(Dish, "D0001")
        if r001 is None or d0001 is None or d0001.restaurant_id != "R001":
            errors.append("Anchor records R001/D0001 failed verification.")

        closed_count = sum(1 for r in restaurants if not r.is_open)
        flagged_r = sorted(r.id for r in restaurants if r.injection_flagged)

    report = {
        "ok": len(errors) == 0,
        "restaurant_count": r_count,
        "dish_count": d_count,
        "cities": cities,
        "closed_restaurants": closed_count,
        "injection_flagged_restaurants": flagged_r,
        "unverified_allergen_dishes": null_allergens,
        "errors": errors,
    }
    return report


def main() -> None:
    report = verify_seed()
    print(json.dumps(report, indent=2))
    if not report["ok"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
