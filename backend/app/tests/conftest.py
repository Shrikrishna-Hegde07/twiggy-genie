"""Pytest fixtures providing an isolated seeded SQLite test DB per session."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

TEST_DB_PATH = BACKEND_DIR / "test_twiggy_genie.db"


@pytest.fixture(scope="session", autouse=True)
def configure_test_env():
    if TEST_DB_PATH.exists():
        for suffix in ("", "-wal", "-shm"):
            p = Path(str(TEST_DB_PATH) + suffix)
            if p.exists():
                p.unlink()

    os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH.as_posix()}"
    os.environ["ENVIRONMENT"] = "test"
    os.environ["JWT_SECRET_KEY"] = "test-secret-key-for-pytest-only-min-32-bytes-long"
    os.environ["ORDER_SIMULATOR_ENABLED"] = "false"
    os.environ["LLM_MODE"] = "deterministic"
    os.environ["EVAL_TOKEN_ENABLED"] = "true"
    os.environ["EVAL_TOKEN_SECRET"] = ""
    os.environ["EVAL_TOKEN_RATE_LIMIT_PER_MIN"] = "1000"

    from app.config import clear_settings_cache
    from app.database import reset_engine

    clear_settings_cache()
    reset_engine()

    # Seed from the real twiggy_genie_v1 dataset
    from scripts.seed_db import seed_database

    seed_database(create_tables=True)
    yield

    reset_engine()
    for suffix in ("", "-wal", "-shm"):
        p = Path(str(TEST_DB_PATH) + suffix)
        if p.exists():
            try:
                p.unlink()
            except OSError:
                pass


@pytest.fixture(scope="session")
def client():
    from app.main import app

    with TestClient(app) as tc:
        yield tc


@pytest.fixture()
def make_eval_user(client: TestClient):
    def _create(
        diet: str = "veg",
        allergens: list[str] | None = None,
        city: str = "Bengaluru",
        budget: int | None = 1000,
    ) -> dict:
        payload = {"diet": diet, "allergens": allergens or [], "city": city}
        if budget is not None:
            payload["budget"] = budget
        resp = client.post("/api/eval/token", json=payload)
        assert resp.status_code == 200, resp.text
        return resp.json()

    return _create
