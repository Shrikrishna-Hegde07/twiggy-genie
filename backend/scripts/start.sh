#!/bin/sh
set -e

echo "Running Alembic migrations..."
alembic upgrade head

echo "Seeding twiggy_genie_v1 dataset (idempotent)..."
python scripts/seed_db.py

echo "Verifying seed integrity..."
python scripts/verify_seed.py

PORT_VAL="${PORT:-${API_PORT:-8000}}"
echo "Starting Twiggy Genie API + MCP server on 0.0.0.0:${PORT_VAL}..."
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT_VAL}"
