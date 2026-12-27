"""Health and readiness API endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Response
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.config import MCP_TOOL_NAMES, get_settings
from app.database import get_db
from app.models import Dish, Restaurant

router = APIRouter(tags=["Health"])


@router.get("/health")
def health() -> dict:
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.app_name,
        "environment": settings.environment,
        "mcp_endpoint": "/mcp",
        "mcp_tools": list(MCP_TOOL_NAMES),
        "llm_mode": "llm" if settings.llm_enabled else "deterministic_fallback",
    }


@router.get("/ready")
def ready(response: Response, db: Session = Depends(get_db)) -> dict:
    try:
        db.execute(text("SELECT 1"))
        restaurants = db.scalar(select(func.count(Restaurant.id))) or 0
        dishes = db.scalar(select(func.count(Dish.id))) or 0
        seeded = restaurants == 120 and dishes == 3000
        if not seeded:
            response.status_code = 503
        return {
            "status": "ready" if seeded else "degraded",
            "database": "connected",
            "restaurants": restaurants,
            "dishes": dishes,
            "seeded": seeded,
        }
    except Exception as exc:
        response.status_code = 503
        return {
            "status": "not_ready",
            "database": "error",
            "detail": type(exc).__name__,
        }
