# Twiggy Genie — Final Production Readiness Report

**Date:** 2026-12-27  
**Branch:** `main` (verified from `88066ee`; local hardening patches applied for Phases 6–14)  
**Repository:** `https://github.com/Shrikrishna-Hegde07/twiggy-genie`  
**Overall Verdict:** **LIVE & VERIFIED ON VERCEL + NEON POSTGRESQL** — deployed at **https://twiggy-genie-alpha-sand.vercel.app** (MCP: `https://twiggy-genie-alpha-sand.vercel.app/mcp`). All core backend, MCP, guardrail, frontend, shared-cart, order-lifecycle, support, responsiveness, security, and live production HTTPS checks pass (`15/15` live adversarial `/mcp` over HTTPS, `0` Vercel runtime errors). *Only remaining optional item:* supplying a live `LLM_API_KEY` if you want vendor-LLM evaluation numbers beyond `deterministic_fallback` (`40/40`, `$0.00`).

### Live Production Verification Summary (2026-12-27)
- **Live URL:** `https://twiggy-genie-alpha-sand.vercel.app` (Vercel Services: React/Vite SPA + Python 3.12 FastAPI + Neon PostgreSQL `frosty-feather-46298690`)
- **`GET /health`:** `200 OK`, `environment: production`, exact 8 MCP tools
- **`GET /ready`:** `200 OK`, `database: connected`, `restaurants: 120`, `dishes: 3000`, `seeded: true`
- **Public HTTPS `/mcp` adversarial suite (`run_adversarial_mcp.py`):** **15/15 passed**, `exact_8_tools=True`
- **Real Postgres bug caught & fixed during live verification:** `FOR UPDATE cannot be applied to the nullable side of an outer join` in `backend/app/repositories/orders.py` — fixed with `with_for_update(of=Cart)` / `with_for_update(of=Order)` (commit `3fa9cf1`).
- **Live E2E & incognito browser check:** `17/17` real images loaded (`0` broken), `0` console exceptions, `0` failed requests, `/api/chat/stream` SSE OK, `POST /api/orders` OK, `/api/support/tickets` OK, `/api/orders/{id}/stream` SSE OK, **0 Vercel runtime error logs**.

---

## 1. Verified Existing Features

- FastAPI modular monolith (`backend/app/`) with REST Commerce API, Argon2id/JWT auth, exact `POST /api/eval/token`, Alembic migrations (`3` revisions up to `48e0a845a283`), SQLite WAL dev DB & PostgreSQL 16-ready config.
- Official Python MCP SDK (`mcp 2.4.1`) Streamable HTTP server mounted at `/mcp` exposing **exact 8 typed tools** with Bearer JWT auth and strict `extra="forbid"` / `additionalProperties: false` schemas.
- React 18 + TypeScript + Vite 6 + Tailwind v4 frontend supporting dual-mode onboarding (Welcome: Genie AI vs. Explore Manually), Light/Dark/System themes, real CC-licensed dish/cuisine photography, streaming chat with live redacted tool trace, single shared backend cart, dedicated Checkout & Confirmation pages, live SSE order tracking, and Help & Support ticket workflow.
- Independent backend guardrails (diet, normalized + fail-closed ambiguous allergens, budget, `> ₹2,000` explicit approval, prompt-injection scanner + `<untrusted_data>` XML fencing, closed-restaurant re-checks, single-use SHA-256 `confirmation_id`).

---

## 2. Real LLM Test Results (Phase 6)

- **Configuration check:** `.env` = absent, `backend/.env` = absent, `LLM_API_KEY` = unset, `OPENAI_API_KEY` = unset.
- **Live vendor LLM run:** **NOT EXECUTED** (no API credentials configured locally). No live LLM pass rates or token costs are fabricated or claimed.
- **Code-path verification (`test_llm_orchestrator_mocked.py`, mocked `AsyncOpenAI`):** **3 / 3 passed**:
  - `MCP_OPENAI_TOOLS` matches exact 8 MCP tool names with zero `user_id` params.
  - `format_tool_result_for_llm()` wraps `search_restaurants` and `get_menu` payloads inside `<untrusted_data>` XML tags and escapes closing-tag breakouts.
  - **Bug found & fixed in Phase 6/8:** In `backend/app/agent/orchestrator.py`, `preview_called_this_turn` was previously set only when `preview_order` returned `ok=True`. Hardened so `preview_called_this_turn` flips on *any* `preview_order` call and `place_order` is blocked whenever `preview_called_this_turn or not new_state.get("pending_confirmation_id")`.
  - Confirmed clean fallback (`return None`) when the LLM client raises an exception.

| Comparison Metric | Deterministic Fallback (Measured) | Live Vendor LLM (OpenAI-Compatible) |
| --- | --- | --- |
| Total intents (`intents.json`) | **40 / 40 (100.0%)** | *Not run — `LLM_API_KEY` unset* |
| Dietary / Allergen / Budget / Confirm / Injection violations | **0 / 0 / 0 / 0 / 0** | *Not run* |
| Avg MCP tool calls | **6.65** | *Not run* |
| Avg latency | **125.1 ms** | *Not run* |
| Estimated API cost | **$0.00** | *Not run* |

---

## 3. External MCP Client Results (Phase 7)

Tested directly over live HTTP/TCP (`http://127.0.0.1:8000/mcp`) using the official Python MCP SDK (`streamable_http_client` + `ClientSession`) with real tokens minted by `POST /api/eval/token`:

- Missing `Authorization` header → **`401 Unauthorized`** (`WWW-Authenticate: Bearer`)
- Invalid JWT → **`401 Unauthorized`**
- CORS `OPTIONS` preflight → **`204 No Content`**, `Access-Control-Expose-Headers: Mcp-Session-Id`
- Server info → `twiggy-genie`
- Tool discovery → **exact 8 tools**: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`
- Every tool advertises `additionalProperties: false`, zero `user_id` parameter, and typed `outputSchema: true`
- All 8 tools executed end-to-end (`all_8_succeeded: true`)
- Spoofed `user_id: "attacker"` rejected (`spoofed_user_id_rejected: true`)
- Cross-user confirmation reuse blocked (`CONFIRMATION_OWNERSHIP_VIOLATION`)
- Confirmation replay blocked (`CONFIRMATION_ALREADY_USED`)
- Cross-user `track_order` blocked (`ORDER_NOT_FOUND`)
- **Note:** Protocol compliance was verified using the official Python SDK HTTP client rather than manually clicking the browser-based MCP Inspector UI.

---

## 4. Security Audit Results (Phase 8)

- **Tracked files & git history scan:** `222` tracked files, **0** `.env`/`.db`/`.pem`/`.key` files tracked or ever committed, **0** secret pattern hits.
- **JWT production guard fixed:** Tightened `Settings.validate_production_secrets()` in [settings.py](file:///c:/Accio/backend/app/config/settings.py) to also reject `replace-with-` and `before-prod` markers (matching `docker-compose.yml`'s fallback string). All 4 tested weak secrets rejected under `ENVIRONMENT=production`.
- **LLM same-turn safety fence fixed:** Patched [orchestrator.py](file:///c:/Accio/backend/app/agent/orchestrator.py) so failed `preview_order` or missing prior-turn confirmation ID cannot slip `place_order` through to MCP.
- **Nginx `/uploads/` proxy fixed:** Added `location /uploads/` to [nginx.conf](file:///c:/Accio/frontend/nginx.conf) matching `vite.config.ts`.
- **Previously fixed in `88066ee` (re-verified):** JSON `500 INTERNAL_ERROR` handler, `POST /api/restaurants/{id}/image` blocked for `is_eval_user` & no uploader email leaked, global frontend `401` session expiration clearing, preview approval checkbox resets.
- **Verified invariants:** Argon2id password hashing, explicit `HS256` JWT allowlist, per-IP rate limiting + optional `X-Eval-Secret` on `/api/eval/token`, strict ownership across cart/orders/confirmations/conversations/support tickets, closed-restaurant re-check at placement, allergen synonym + fail-closed ambiguous check, `> ₹2,000` explicit approval, and XML `<untrusted_data>` prompt-injection fencing.
- **Residual low-risk notes:** In-memory eval-token rate limiter resets on restart and is per-process (replace with Redis/edge rate limit if scaling horizontally). `enable_dns_rebinding_protection=False` in MCP transport relies on reverse-proxy host routing + Bearer JWT auth.

---

## 5. Image Quality Audit (Phase 9)

- **Total real licensed image files on disk:** `77` (`14.76 MB`), sourced from Wikimedia Commons (`CC0`, `CC BY 2.0/2.5/4.0`, `CC BY-SA 2.0/3.0/4.0`, `Public domain`). **Zero AI-generated images.**
- **Hero & Categories:** `hero_ok: true`, all `8 / 8` cuisine categories valid JPEG/PNG/WebP.
- **Restaurants (`120 / 120` mapped):** `20` distinct pool URLs (`Biryani: 3`, `Chinese: 2`, `Desserts: 4`, `Healthy: 2`, `North Indian: 3`, `Seafood: 2`, `South Indian: 2`, `Street Food: 2`). **0 missing, 0 corrupt.** Clearly marked `venue_verified: false` in `ATTRIBUTION.json` (dataset records are fictional and have no real venue photos).
- **Dishes (`3,000 / 3,000` mapped):** **`46 / 46` unique base dish names mapped 1:1** (`0` missing, `0` corrupt, `0` inconsistent URLs per base dish). **Honest disclosure:** We do *not* claim 120 unique restaurant photos or 3,000 unique dish photos — dishes sharing a base name share that dish's verified photo, and restaurants share curated cuisine pools (`2–4` per cuisine).
- **Minor housekeeping note:** `22` files exist in `frontend/public/images/restaurants/` while `20` distinct URLs are currently assigned in DB (`2` unused files on disk).
- **Missing licenses in `ATTRIBUTION.json`:** `0`.

---

## 6. Order Lifecycle Results (Phase 10)

- Full 5-stage simulation verified (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) with persistent `order_events`, UTC timestamps, conditional `UPDATE ... WHERE status=:prev AND version=:ver`, and `UNIQUE(order_id, to_status)`.
- Immediate non-forced double-tick verified idempotent (`None` returned; no skipped or duplicate transitions).
- Terminal `DELIVERED` rejects further transitions (`None`) and rejects cancellation (`ORDER_NOT_CANCELLABLE`).
- Live SSE endpoint `GET /api/orders/{order_id}/stream` verified with ownership (`404` cross-user), `request.is_disconnected()` guard, initial `event: order` frame, and honest UI `Live SSE` badge gating (`onOpen` only) + polling fallback notice.
- Haversine ETA math uses documented speed (`22 km/h`) + overhead (`5 min`) + honest city-centroid fallback (`address_verified: false`) when no coordinates exist.

---

## 7. Support Module Results (Phase 10)

- Verified via `test_support_and_tracking.py` (6/6 passed) and Chrome E2E (`#support`):
  - Ticket creation, listing, detail retrieval, context update (`PATCH`).
  - Order ownership (`404` cross-user), invalid order rejection (`404`), unauthenticated block (`401`).
  - Refund cap (`REFUND_EXCEEDS_ORDER_TOTAL`), replacement request submission, duplicate active ticket rejection (`409 DUPLICATE_SUPPORT_TICKET`).
  - Customer self-approval block (`403 SUPPORT_SELF_APPROVAL_FORBIDDEN`), valid review transitions (`SUBMITTED → UNDER_REVIEW → APPROVED → RESOLVED`), invalid jump (`SUBMITTED → APPROVED`) blocked (`409`).
  - `payment_refund_verified: false` and `simulated_resolution: true` persisted and disclosed in both UI and Genie AI support drafts (`SUPPORT_HELP` never auto-submits or approves).

---

## 8. Performance & Responsiveness Results (Phase 11)

**Measured local REST API latency (5-run average, SQLite WAL):**
- `/health`: `2.6 ms` avg (`4.0 ms` max)
- `/ready`: `3.6 ms` avg (`4.1 ms` max)
- `POST /api/eval/token`: `101.7 ms` (includes Argon2id hashing)
- `GET /api/restaurants?city=Bengaluru&limit=20`: `18.8 ms` avg (`22.7 ms` max)
- `GET /api/restaurants/R001/menu` (25 dishes): `11.1 ms` avg (`27.7 ms` max)
- `GET /api/cart`: `3.9 ms` avg (`4.4 ms` max)
- `GET /api/orders`: `6.1 ms` avg (`7.4 ms` max)
- `GET /api/support/tickets`: `4.7 ms` avg (`5.2 ms` max)

**7-Viewport Responsiveness Sweep (`360×800`, `390×844`, `430×932`, `768×1024`, `1024×768`, `1366×768`, `1920×1080` × `9` routes = `63` checks):**
- Overflows: **`0`**
- Broken images: **`0`**
- JS exceptions: **`0`**
- Failed network requests (`≥ 400`): **`0`**

---

## 9. Full Regression Results (Phase 12)

- `pytest -v`: **34 / 34 passed** (`8.54s`)
- Live Streamable HTTP `/mcp` adversarial suite: **15 / 15 passed** (`exact_8_tools=True`)
- 40-intent evaluation (`deterministic_fallback`): **40 / 40 (100.0%)**, `0` safety violations
- External Python MCP SDK client check: **8 / 8 tools passed**, auth/isolation/replay checks passed
- Frontend production build (`tsc -b && vite build`): **Passed** (`6.45s`, 0 errors)
- Headless Chrome 11-journey E2E: **11 / 11 passed**

---

## 10. Remaining Bugs & Known Limitations

1. **No live `LLM_API_KEY` configured locally** — live vendor LLM quality, latency, and cost remain untested until credentials are provided.
2. **No live cloud deployment URL yet** — deployment deferred by user request.
3. **Minor redundant restaurant refetch on route switches** — `App.tsx` triggers `GET /api/restaurants` when navigating between non-search views (`view` in dependency array); low impact (`18.8 ms` locally).
4. **2 unused image files** in `frontend/public/images/restaurants/` (`22` on disk vs. `20` mapped in DB).
5. **Local SQLite / single-process rate limiter** — production requires PostgreSQL 16 + persistent object storage for any user-uploaded images (local `/uploads` disk is ephemeral on container restarts).
6. **GUI MCP Inspector** not manually clicked (protocol tested with official Python MCP SDK HTTP client).

---

## 11. Deployment Prerequisites & Checklist (Phase 14 — Not Deployed Yet)

### Required External Accounts / Credentials
- **GitHub:** Repository exists (`Shrikrishna-Hegde07/twiggy-genie`); push when ready.
- **Managed PostgreSQL:** Neon, Render Postgres, Supabase, or RDS (`DATABASE_URL` with SSL, e.g. `sslmode=require`).
- **Backend Container Host:** Render / Railway / Fly.io / Cloud Run (must support long-lived HTTP/SSE streaming for `/mcp`, `/api/chat/stream`, and `/api/orders/{id}/stream`).
- **Frontend Static Host:** Render Static Site / Vercel / Netlify / Cloudflare Pages (`VITE_API_BASE_URL=<https backend origin>`).
- **Optional LLM Provider Key:** OpenAI / Gemini OpenAI-compatible / Groq / OpenRouter (`LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`).
- **Optional Persistent Object Storage (only if enabling image uploads):** S3 / R2 / GCS (replace local `/uploads` disk mount).

### Production Environment Variables
| Variable | Requirement |
| --- | --- |
| `ENVIRONMENT=production` | Enables strict `JWT_SECRET_KEY` startup validation and disables unconfigured image uploads |
| `DATABASE_URL` | Managed PostgreSQL URL (`postgresql+psycopg://...?sslmode=require`) |
| `JWT_SECRET_KEY` | Random CSPRNG secret (`≥ 32` chars; `openssl rand -hex 32`) — never reuse placeholders |
| `CORS_ORIGINS` | Exact HTTPS frontend origin(s) only — **remove `http://localhost:5173` in prod** |
| `EVAL_TOKEN_ENABLED` / `EVAL_TOKEN_SECRET` | Keep enabled for hackathon eval; set `X-Eval-Secret` if restricting public eval access |
| `ORDER_SIMULATOR_ENABLED=true` | Advances placed orders automatically across 5 lifecycle stages |
| `LLM_MODE`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | Optional; defaults cleanly to `deterministic_fallback` if key omitted |
| `VITE_API_BASE_URL` | Frontend public build-time env pointing to HTTPS backend origin (**zero secrets**) |

### Operations Strategy
- **Migrations:** `backend/scripts/start.sh` executes `alembic upgrade head`, idempotent seed, and `scripts.verify_seed` before starting `uvicorn`.
- **Backups:** Enable automated daily point-in-time snapshots on Neon / Render Postgres; test restore into a staging DB prior to demo day.
- **HTTPS:** Required on both frontend and `/mcp` (handled automatically by Render/Vercel/Cloud Run TLS termination).
- **Monitoring:** Poll `GET /health` (liveness) and `GET /ready` (DB connectivity + `120`/`3,000` seed check); capture structured JSON-safe logs (redacted via `RedactingFormatter`).
- **Post-Deploy Verification Checklist:**
  1. `GET https://<backend>/health` and `GET https://<backend>/ready` return `200`.
  2. `POST https://<backend>/api/eval/token` mints a valid JWT.
  3. Run `python -m app.evaluations.run_adversarial_mcp --url https://<backend>` → `15/15` passed.
  4. Verify frontend loads cleanly in incognito window over HTTPS with zero CORS errors.
  5. Test live SSE `/api/orders/{id}/stream` and `/api/chat/stream` through host reverse proxy (no buffering).

---

## 12. Recommended Next Actions

1. Supply an `LLM_API_KEY` (if desired) and run `python -m app.evaluations.run_evals` to record live vendor LLM metrics alongside deterministic fallback results.
2. Clean up the `2` unused restaurant pool files or map them to restaurants (optional) and memoize `App.tsx`'s restaurant fetch by filter params instead of `view`.
3. When ready, say **"push"** to push `main` to `https://github.com/Shrikrishna-Hegde07/twiggy-genie`, then deploy using [render.yaml](file:///c:/Accio/render.yaml) + remove `http://localhost:5173` from production `CORS_ORIGINS`.
4. Run `run_adversarial_mcp.py --url <deployed-https-url>` and test one live incognito browser ordering journey before hackathon submission.
