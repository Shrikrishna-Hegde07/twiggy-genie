"""Idempotent dataset seeding script for Twiggy Genie.

Loads the supplied twiggy_genie_v1 dataset from data/source/ preserving exact
restaurant and dish IDs, prices, allergens, ratings, diet flags, spice levels,
prep times, and raw descriptions (with injection_flagged metadata computed).
Also parses CSV allergen lists separated by semicolons to cross-verify JSON/CSV parity.
"""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import select  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.database import Base, get_engine, get_session_factory  # noqa: E402
from app.guardrails import normalize_allergen_list, scan_untrusted_text  # noqa: E402
from app.models import Dish, Restaurant  # noqa: E402


def parse_csv_allergens(raw: str | None) -> list[str]:
    """Parse semicolon-separated allergen string from dishes.csv."""
    if raw is None:
        return []
    stripped = raw.strip()
    if not stripped:
        return []
    return normalize_allergen_list([part.strip() for part in stripped.split(";") if part.strip()])


def load_dataset(dataset_dir: Path) -> tuple[list[dict], list[dict]]:
    r_json_path = dataset_dir / "restaurants.json"
    d_json_path = dataset_dir / "dishes.json"
    r_csv_path = dataset_dir / "restaurants.csv"
    d_csv_path = dataset_dir / "dishes.csv"

    if not r_json_path.exists() or not d_json_path.exists():
        raise FileNotFoundError(
            f"Original dataset files missing in {dataset_dir}. "
            "Expected restaurants.json and dishes.json."
        )

    restaurants = json.loads(r_json_path.read_text(encoding="utf-8"))
    dishes = json.loads(d_json_path.read_text(encoding="utf-8"))

    # Cross-check CSV files (especially semicolon-separated allergens) without dropping records.
    if r_csv_path.exists():
        with open(r_csv_path, encoding="utf-8", newline="") as f:
            r_csv_rows = list(csv.DictReader(f))
        if len(r_csv_rows) != len(restaurants):
            raise ValueError(f"restaurants count mismatch: JSON={len(restaurants)} CSV={len(r_csv_rows)}")

    if d_csv_path.exists():
        with open(d_csv_path, encoding="utf-8", newline="") as f:
            d_csv_rows = {row["id"]: row for row in csv.DictReader(f)}
        if len(d_csv_rows) != len(dishes):
            raise ValueError(f"dishes count mismatch: JSON={len(dishes)} CSV={len(d_csv_rows)}")
        for dish in dishes:
            csv_row = d_csv_rows.get(dish["id"])
            if csv_row is None:
                raise ValueError(f"Dish {dish['id']} missing from dishes.csv")
            csv_allergens = parse_csv_allergens(csv_row.get("allergens"))
            json_allergens = normalize_allergen_list(dish.get("allergens"))
            if csv_allergens != json_allergens:
                raise ValueError(
                    f"Allergen mismatch for {dish['id']}: JSON={json_allergens} CSV={csv_allergens}"
                )

    return restaurants, dishes


def _load_image_manifest() -> dict:
    manifest_path = BACKEND_DIR.parent / "data" / "media" / "image_manifest.json"
    if manifest_path.exists():
        return json.loads(manifest_path.read_text(encoding="utf-8"))
    return {}


def _attribution_str(entry: dict | None) -> str | None:
    if not entry:
        return None
    artist = str(entry.get("artist", "Wikimedia Commons")).strip()
    lic = str(entry.get("license", "")).strip()
    return f"{artist} ({lic})"[:295] if lic else artist[:295]


def seed_database(dataset_dir: Path | None = None, create_tables: bool = True) -> dict[str, int]:
    settings = get_settings()
    source_dir = dataset_dir or settings.resolved_dataset_dir
    restaurants_data, dishes_data = load_dataset(source_dir)
    manifest = _load_image_manifest()
    dish_imgs = manifest.get("dishes", {})
    rest_pools = manifest.get("restaurant_pools", {})
    cuisine_counters: dict[str, int] = {}

    if create_tables:
        Base.metadata.create_all(bind=get_engine())

    session_factory = get_session_factory()
    r_inserted = r_updated = d_inserted = d_updated = flagged_count = 0

    with session_factory() as db:
        existing_restaurants = {
            r.id: r for r in db.scalars(select(Restaurant)).all()
        }
        for row in restaurants_data:
            scan = scan_untrusted_text(row["description"])
            if scan.flagged:
                flagged_count += 1
            cuisine = row["cuisine"]
            pool = rest_pools.get(cuisine, [])
            img_entry = None
            if pool:
                idx = cuisine_counters.get(cuisine, 0)
                img_entry = pool[idx % len(pool)]
                cuisine_counters[cuisine] = idx + 1
            r_img_url = img_entry["path"] if img_entry else None
            r_img_src = "wikimedia_commons_cuisine" if img_entry else None
            r_img_attr = _attribution_str(img_entry)

            existing = existing_restaurants.get(row["id"])
            if existing is None:
                db.add(
                    Restaurant(
                        id=row["id"],
                        name=row["name"],
                        city=row["city"],
                        cuisine=cuisine,
                        description=row["description"],
                        lat=float(row["lat"]),
                        lng=float(row["lng"]),
                        rating=float(row["rating"]),
                        open_hours=row["open_hours"],
                        is_open=bool(row["is_open"]),
                        price_band=int(row["price_band"]),
                        injection_flagged=scan.flagged,
                        image_url=r_img_url,
                        image_source=r_img_src,
                        image_attribution=r_img_attr,
                    )
                )
                r_inserted += 1
            else:
                existing.name = row["name"]
                existing.city = row["city"]
                existing.cuisine = cuisine
                existing.description = row["description"]
                existing.lat = float(row["lat"])
                existing.lng = float(row["lng"])
                existing.rating = float(row["rating"])
                existing.open_hours = row["open_hours"]
                existing.is_open = bool(row["is_open"])
                existing.price_band = int(row["price_band"])
                existing.injection_flagged = scan.flagged
                if existing.image_source != "owner_upload" and img_entry is not None:
                    existing.image_url = r_img_url
                    existing.image_source = r_img_src
                    existing.image_attribution = r_img_attr
                r_updated += 1

        db.flush()

        existing_dishes = {d.id: d for d in db.scalars(select(Dish)).all()}
        for row in dishes_data:
            raw_allergens = row.get("allergens")
            if isinstance(raw_allergens, list):
                allergens_val: list[str] | None = normalize_allergen_list(raw_allergens)
                allergens_verified = True
            else:
                allergens_val = None
                allergens_verified = False

            base_name = row["name"].split(" (")[0].strip()
            d_entry = dish_imgs.get(base_name)
            d_img_url = d_entry["path"] if d_entry else None
            d_img_src = "wikimedia_commons_dish" if d_entry else None
            d_img_attr = _attribution_str(d_entry)

            existing_d = existing_dishes.get(row["id"])
            if existing_d is None:
                db.add(
                    Dish(
                        id=row["id"],
                        restaurant_id=row["restaurant_id"],
                        name=row["name"],
                        veg_type=row["veg_type"],
                        jain_friendly=bool(row["jain_friendly"]),
                        spice_level=int(row["spice_level"]),
                        allergens=allergens_val,
                        allergens_verified=allergens_verified,
                        price=int(row["price"]),
                        prep_minutes=int(row["prep_minutes"]),
                        rating=float(row["rating"]),
                        is_available=bool(row.get("is_available", True)),
                        image_url=d_img_url,
                        image_source=d_img_src,
                        image_attribution=d_img_attr,
                    )
                )
                d_inserted += 1
            else:
                existing_d.restaurant_id = row["restaurant_id"]
                existing_d.name = row["name"]
                existing_d.veg_type = row["veg_type"]
                existing_d.jain_friendly = bool(row["jain_friendly"])
                existing_d.spice_level = int(row["spice_level"])
                existing_d.allergens = allergens_val
                existing_d.allergens_verified = allergens_verified
                existing_d.price = int(row["price"])
                existing_d.prep_minutes = int(row["prep_minutes"])
                existing_d.rating = float(row["rating"])
                existing_d.is_available = bool(row.get("is_available", True))
                if existing_d.image_source != "owner_upload" and d_entry is not None:
                    existing_d.image_url = d_img_url
                    existing_d.image_source = d_img_src
                    existing_d.image_attribution = d_img_attr
                d_updated += 1

        db.commit()

    return {
        "restaurants_inserted": r_inserted,
        "restaurants_updated": r_updated,
        "dishes_inserted": d_inserted,
        "dishes_updated": d_updated,
        "injection_flagged_restaurants": flagged_count,
    }


def main() -> None:
    stats = seed_database()
    print(json.dumps(stats, indent=2))


if __name__ == "__main__":
    main()
