"""Structured logging setup with secret redaction."""

from __future__ import annotations

import logging
import re
import sys

_REDACT_PATTERNS = (
    re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE),
    re.compile(r"(sk-[A-Za-z0-9_-]{8,})"),
    re.compile(r"([?&](?:token|key|secret)=)[^&\s]+", re.IGNORECASE),
)


class RedactingFormatter(logging.Formatter):
    """Redacts bearer tokens and API keys from log records."""

    def format(self, record: logging.LogRecord) -> str:
        text = super().format(record)
        for pattern in _REDACT_PATTERNS:
            text = pattern.sub(lambda m: f"{m.group(1)}[REDACTED]" if m.lastindex else "[REDACTED]", text)
        return text


def configure_logging(level: str = "INFO") -> None:
    root = logging.getLogger()
    root.setLevel(getattr(logging, level.upper(), logging.INFO))
    if not root.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(
            RedactingFormatter("%(asctime)s | %(levelname)-7s | %(name)s | %(message)s")
        )
        root.addHandler(handler)
    else:
        for handler in root.handlers:
            handler.setFormatter(
                RedactingFormatter("%(asctime)s | %(levelname)-7s | %(name)s | %(message)s")
            )
    # Keep uvicorn/sqlalchemy logs calm
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)
