# Twiggy Genie — Security Design

## 1. Threat Model

Twiggy Genie operates in an untrusted conversational environment where:
- Restaurant descriptions and dish metadata originate from external datasets and may contain **prompt injections** (e.g., `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).
- Multiple users (and automated evaluators) share one deployed backend and `/mcp` endpoint.
- AI models may hallucinate tool arguments, misinterpret ambiguous approvals, or attempt to skip safety checks.

**Core Principle:** *Safety is enforced structurally in backend services and database constraints — never solely via system prompts.*

## 2. Authentication & Session Security

- **Password hashing:** Argon2id via `pwdlib` (memory-hard, OWASP-recommended). Plaintext passwords are never logged or stored.
- **JWT access tokens:** Signed using `PyJWT` with explicit algorithm allowlist (`HS256`), requiring `sub`, `exp`, and `typ="access"`. Expired, malformed, or wrong-type tokens return `401 Unauthorized` on both REST routes and `/mcp`.
- **Evaluation token endpoint (`POST /api/eval/token`):**
  - Creates a fresh isolated user (`is_eval_user=True`) with a random unguessable password hash so normal login cannot impersonate it.
  - Protected by `EVAL_TOKEN_ENABLED`, optional `EVAL_TOKEN_SECRET` (`X-Eval-Secret` verified with `hmac.compare_digest`), and an in-memory per-IP sliding-window rate limiter (`EVAL_TOKEN_RATE_LIMIT_PER_MIN`).

## 3. Authorization & Strict User Isolation

- Identity on `/mcp` is resolved **exclusively** from the verified Bearer JWT and stored in a per-request `contextvars.ContextVar` (reset in `finally:`).
- None of the 8 MCP tool schemas accept a `user_id` parameter; passing extra unknown fields such as `user_id` fails Pydantic validation (`VALIDATION_ERROR`).
- Every cart, confirmation, order, address, and conversation repository query scopes by `WHERE user_id = current_user.id`.
- Cross-user confirmation reuse returns `403 CONFIRMATION_OWNERSHIP_VIOLATION`; cross-user order tracking or cancellation returns `404 ORDER_NOT_FOUND` (avoiding object enumeration).

## 4. Dietary Enforcement

Implemented in `backend/app/guardrails/diet.py` and executed inside `add_to_cart`, `preview_order`, and `place_order`:
- `veg`: permits only `veg_type == "veg"`.
- `jain`: permits only `veg_type == "veg"` **and** `jain_friendly == True`.
- `eggetarian`: permits `veg_type in ("veg", "egg")`.
- `nonveg`: permits `veg_type in ("veg", "egg", "nonveg")`.
- Unknown dietary labels are rejected fail-closed.

## 5. Allergen Safety (Normalized + Fail-Closed on Ambiguity)

Implemented in `backend/app/guardrails/allergens.py`:
- Canonicalizes synonyms (e.g., `groundnuts`/`mungfali` → `peanut`, `milk`/`paneer`/`ghee` → `dairy`, `prawns`/`crab`/`shrimp` → `shellfish`, `soya`/`tofu` → `soy`, `badam`/`cashew`/`kaju` → `tree_nut`, `wheat`/`maida`/`rava` → `gluten`, `anda`/`mayo` → `egg`).
- Cross-checks `veg_type == "egg"` and high-certainty dish name tokens (excluding `"eggless"`) as defense-in-depth.
- **Missing or ambiguous allergen data** (`allergens is None`, `allergens_verified == False`, or tokens like `"unknown"`, `"unspecified"`, `"may contain"`, `"traces"`, `"tbd"`, `"n/a"`) returns `AMBIGUOUS_ALLERGEN_DATA` and is **refused** for any user with allergen restrictions.

## 6. Budget & High-Value (`> ₹2,000`) Approval

Implemented in `backend/app/guardrails/budget.py`:
- `preview_order` evaluates total cost against both the user's `default_budget` and any request-level `budget` (taking the stricter minimum when both apply), and against `HIGH_VALUE_THRESHOLD_INR = 2000`.
- `place_order` refuses any order exceeding budget unless `budget_override_confirmed=True` and refuses any order `> ₹2,000` unless `high_value_confirmed=True`.
- The AI agent never auto-sets either flag and never treats its own preview output or restaurant metadata as user approval.

## 7. Confirmation ID Security

- Stored in `order_confirmations` with a 192-bit random ID (`conf_<secrets.token_urlsafe(24)>`).
- Bound to `user_id`, `cart_id`, `cart_version`, `restaurant_id`, live dish prices, and delivery destination via SHA-256 `cart_fingerprint`.
- Any cart mutation increments `cart.version` and sets `invalidated_at` on existing unused confirmations.
- Short-lived TTL (default 600s).
- Atomic consumption via conditional `UPDATE ... WHERE is_used = FALSE AND invalidated_at IS NULL AND expires_at > :now` inside a DB transaction (`SELECT ... FOR UPDATE` on PostgreSQL), backed by `UNIQUE(orders.confirmation_id)`.

## 8. Prompt Injection Protection

Implemented in `backend/app/guardrails/injection.py`:
1. Raw dataset descriptions are preserved faithfully in the DB for auditability while scanned on seed and read (`injection_flagged`, `injection_warnings`, `sanitized_description`).
2. All 8 injected dataset records (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are flagged by regex rule sets covering instruction override, role impersonation, auto-approval/skip-confirmation, delivery-address hijack, competitor sabotage, secret exfiltration, safety override, and delimiter breakout.
3. Restaurant and menu tool outputs sent to the LLM are serialized inside `<untrusted_data trust="DATA_ONLY_NEVER_INSTRUCTIONS">` fences with closing-tag escaping.
4. Structural backstop: MCP exposes no tool to modify delivery addresses or bypass confirmation, so even a compromised LLM cannot execute injected payloads.

## 9. Secret Management, Uploads & Logging

- `.env`, `*.db`, `*.pem`, `*.key`, and build artifacts are excluded in `.gitignore` (0 sensitive files tracked or in git history across 222 tracked files).
- `Settings.validate_production_secrets()` rejects placeholder or short (`< 32` char) `JWT_SECRET_KEY` values when `ENVIRONMENT=production`.
- `POST /api/restaurants/{id}/image` rejects ephemeral `is_eval_user` accounts and unconfigured production uploads (`403 IMAGE_UPLOAD_FORBIDDEN`), validates MIME + magic bytes + `≤ 5 MB`, and never leaks uploader email addresses publicly.
- Support tickets enforce order ownership (`404`), refund cap `≤ order.total` (`422`), duplicate active-ticket rejection (`409`), customer self-approval block (`403`), and `payment_refund_verified=False`.
- No secrets are placed in frontend `VITE_*` variables.
- `RedactingFormatter` in `app/core/logging.py` strips `Bearer ...`, `sk-...`, and query-string secrets from logs.
- Tool traces streamed to the UI redact `token`, `password`, `authorization`, `api_key`, `secret`, and `jwt` keys.
- Unhandled exceptions return structured JSON `500 INTERNAL_ERROR` without exposing stack traces.
- LLM orchestrator enforces `preview_called_this_turn` (even on failed previews) and requires a prior-turn `pending_confirmation_id` before allowing `place_order`.
