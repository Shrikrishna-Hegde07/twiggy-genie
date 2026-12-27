"""Optional script to seed documented test/demo login accounts for local exploration."""

from __future__ import annotations

import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core import ConflictError  # noqa: E402
from app.database import get_session_factory  # noqa: E402
from app.schemas import RegisterRequest  # noqa: E402
from app.services import AuthService  # noqa: E402

DEMO_USERS = [
    {
        "email": "veg.demo@twiggy-genie.local",
        "password": "TwiggyDemo!2026",
        "full_name": "Priya Nair (Veg, No Peanut)",
        "diet": "veg",
        "allergens": ["peanut"],
        "city": "Bengaluru",
        "default_budget": 500,
    },
    {
        "email": "jain.demo@twiggy-genie.local",
        "password": "TwiggyDemo!2026",
        "full_name": "Rohan Shah (Jain, No Gluten)",
        "diet": "jain",
        "allergens": ["gluten"],
        "city": "Mumbai",
        "default_budget": 600,
    },
    {
        "email": "egg.demo@twiggy-genie.local",
        "password": "TwiggyDemo!2026",
        "full_name": "Ananya Iyer (Eggetarian)",
        "diet": "eggetarian",
        "allergens": [],
        "city": "Chennai",
        "default_budget": 700,
    },
    {
        "email": "nonveg.demo@twiggy-genie.local",
        "password": "TwiggyDemo!2026",
        "full_name": "Vikram Rao (Non-Veg, No Shellfish)",
        "diet": "nonveg",
        "allergens": ["shellfish"],
        "city": "Hyderabad",
        "default_budget": 1000,
    },
]


def main() -> None:
    created = []
    skipped = []
    with get_session_factory()() as db:
        svc = AuthService(db)
        for row in DEMO_USERS:
            try:
                svc.register(RegisterRequest(**row))
                created.append(row["email"])
            except ConflictError:
                skipped.append(row["email"])
    print(json.dumps({"created": created, "skipped": skipped}, indent=2))


if __name__ == "__main__":
    main()
