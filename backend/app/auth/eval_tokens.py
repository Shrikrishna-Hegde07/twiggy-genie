"""Rate-limited evaluation token protection helper."""

from __future__ import annotations

import hmac
import threading
import time
from collections import defaultdict, deque

from app.config import get_settings
from app.core import ForbiddenError, RateLimitError

_lock = threading.Lock()
_buckets: dict[str, deque[float]] = defaultdict(deque)


def check_eval_token_access(client_ip: str, provided_secret: str | None) -> None:
    """Enforce eval endpoint enablement, optional shared secret, and IP rate limiting."""
    settings = get_settings()
    if not settings.eval_token_enabled:
        raise ForbiddenError(
            "Evaluation token endpoint is disabled in this environment.",
            code="EVAL_ENDPOINT_DISABLED",
        )

    expected_secret = settings.eval_token_secret.strip()
    if expected_secret:
        candidate = (provided_secret or "").strip()
        if not candidate or not hmac.compare_digest(candidate, expected_secret):
            raise ForbiddenError(
                "Invalid or missing X-Eval-Secret header.",
                code="INVALID_EVAL_SECRET",
            )

    now = time.monotonic()
    window = 60.0
    limit = settings.eval_token_rate_limit_per_min
    with _lock:
        dq = _buckets[client_ip or "unknown"]
        while dq and now - dq[0] > window:
            dq.popleft()
        if len(dq) >= limit:
            raise RateLimitError("Evaluation token rate limit exceeded. Try again shortly.")
        dq.append(now)


def reset_eval_rate_limiter() -> None:
    with _lock:
        _buckets.clear()
