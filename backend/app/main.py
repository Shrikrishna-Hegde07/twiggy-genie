"""Twiggy Genie FastAPI application entrypoint mounting REST API and /mcp server."""

from __future__ import annotations

import asyncio
import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pathlib import Path

from app.api import auth_router, chat_router, commerce_router, health_router, support_router
from app.config import get_settings
from app.core import configure_logging, register_exception_handlers
from app.database import Base, get_engine
from app.mcp import AuthenticatedMCPRoute, mcp_server
from app.services import simulator_loop

logger = logging.getLogger("twiggy.main")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    configure_logging(settings.log_level)

    # Ensure schema exists for fresh SQLite dev runs (production uses Alembic migrations).
    if settings.is_sqlite:
        Base.metadata.create_all(bind=get_engine())

    stop_event = asyncio.Event()
    sim_task: asyncio.Task[None] | None = None
    if settings.order_simulator_enabled and not os.environ.get("VERCEL"):
        sim_task = asyncio.create_task(simulator_loop(stop_event))

    # Start official MCP Streamable HTTP session manager inside app lifespan
    async with mcp_server.session_manager.run():
        logger.info("Twiggy Genie started (MCP endpoint: /mcp, env=%s)", settings.environment)
        try:
            yield
        finally:
            stop_event.set()
            if sim_task is not None:
                try:
                    await asyncio.wait_for(sim_task, timeout=3.0)
                except (TimeoutError, asyncio.CancelledError):
                    sim_task.cancel()
    logger.info("Twiggy Genie shut down cleanly.")


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Twiggy Genie API & MCP Server",
        description=(
            "Production-grade AI food ordering platform exposing REST commerce APIs, "
            "an authenticated Streamable HTTP MCP server at `/mcp` (exact 8 tools), "
            "and a streaming Genie AI agent."
        ),
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Mcp-Session-Id"],
    )

    register_exception_handlers(app)

    app.include_router(health_router)
    app.include_router(auth_router)
    app.include_router(commerce_router)
    app.include_router(chat_router)
    app.include_router(support_router)

    # Mount authenticated Streamable HTTP MCP server at /mcp (no 307 redirects)
    app.router.routes.append(AuthenticatedMCPRoute())

    # Serve optional validated restaurant-owner uploaded images (serverless-safe /tmp fallback)
    if os.environ.get("VERCEL"):
        uploads_dir = Path("/tmp/twiggy_uploads")
    else:
        uploads_dir = Path(__file__).resolve().parents[1] / "uploads"
    try:
        uploads_dir.mkdir(parents=True, exist_ok=True)
    except OSError:
        uploads_dir = Path("/tmp/twiggy_uploads")
        uploads_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=str(uploads_dir)), name="uploads")

    return app


app = create_app()
