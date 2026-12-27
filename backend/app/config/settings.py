"""Application settings loaded from environment variables."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    """Typed, validated configuration for Twiggy Genie."""

    model_config = SettingsConfigDict(
        env_file=(str(REPO_ROOT / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # App
    app_name: str = "Twiggy Genie"
    environment: str = "development"
    log_level: str = "INFO"
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"

    # Database
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'twiggy_genie.db').as_posix()}"

    # Auth / JWT
    jwt_secret_key: str = "dev-only-insecure-secret-change-me-in-production-32bytes"
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 1440
    # Gate restaurant image uploads (never allow anonymous/eval mutation in production)
    allow_demo_image_upload: bool = False

    # Eval token endpoint
    eval_token_enabled: bool = True
    eval_token_secret: str = ""
    eval_token_expire_minutes: int = 120
    eval_token_rate_limit_per_min: int = 120

    # Commerce / ETA / Fees / Guardrails
    average_delivery_speed_kmh: float = 22.0
    delivery_overhead_minutes: int = 5
    base_delivery_fee_inr: int = 15
    extra_km_fee_inr: int = 4
    free_delivery_km: int = 3
    max_delivery_fee_inr: int = 45
    platform_fee_inr: int = 5
    high_value_threshold_inr: int = 2000
    confirmation_ttl_seconds: int = Field(default=600, ge=30, le=3600)

    # Order lifecycle simulator
    order_simulator_enabled: bool = True
    order_simulator_interval_seconds: int = Field(default=10, ge=1, le=300)

    # Dataset
    dataset_dir: str = str(REPO_ROOT / "data" / "source")

    # MCP
    mcp_internal_url: str = "http://127.0.0.1:8000/mcp"
    mcp_public_url: str = "http://localhost:8000/mcp"

    # LLM (OpenAI-compatible)
    llm_mode: str = "auto"  # "auto" | "llm" | "deterministic"
    llm_provider: str = "openai_compatible"
    llm_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"
    llm_timeout_seconds: float = 45.0
    llm_temperature: float = 0.1

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_postgres_url(cls, value: str) -> str:
        """Normalize postgres:// or postgresql:// URLs to SQLAlchemy psycopg v3."""
        if isinstance(value, str):
            if value.startswith("postgres://"):
                return "postgresql+psycopg://" + value[len("postgres://") :]
            if value.startswith("postgresql://") and "+psycopg" not in value:
                return "postgresql+psycopg://" + value[len("postgresql://") :]
        return value

    @model_validator(mode="after")
    def validate_production_secrets(self) -> "Settings":
        if self.environment.lower() == "production":
            insecure = (
                "dev-only-insecure-secret",
                "replace-with-",
                "before-prod",
                "changeme",
            )
            if len(self.jwt_secret_key.strip()) < 32 or any(
                marker in self.jwt_secret_key.lower() for marker in insecure
            ):
                raise ValueError(
                    "JWT_SECRET_KEY must be a strong random secret (>= 32 chars) in production."
                )
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def resolved_dataset_dir(self) -> Path:
        path = Path(self.dataset_dir)
        if not path.is_absolute():
            path = (BACKEND_DIR / path).resolve()
        return path

    @property
    def is_production(self) -> bool:
        return self.environment.lower() == "production"

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    @property
    def llm_enabled(self) -> bool:
        if self.llm_mode.lower() == "deterministic":
            return False
        if self.llm_mode.lower() == "llm":
            return bool(self.llm_api_key.strip())
        return bool(self.llm_api_key.strip())


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


def clear_settings_cache() -> None:
    """Clear settings cache (used by tests overriding env vars)."""
    get_settings.cache_clear()
