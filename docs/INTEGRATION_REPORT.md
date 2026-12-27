# Twiggy Genie — Integration Report

**Date:** 2026-12-27  
**Branch / Base Commit:** `main` (auditing from `88066ee` through Phases 6–14)  
**Scope:** Local end-to-end integration verification (REST API, `/mcp` Streamable HTTP, React/Vite UI, SQLite WAL database, guardrails, SSE order tracking, and Help & Support). No cloud deployment or `git push` performed.

---

## 1. Summary Matrix

| Area | Verification Method | Actual Result |
| --- | --- | --- |
| Backend unit + integration tests | `pytest -v` (7 test modules) | **34 / 34 passed** (`8.54s`) |
| 40-intent evaluation (`intents.json`) | `python -m app.evaluations.run_evals` (`deterministic_fallback` mode) | **40 / 40 (100.0%)**, `0` safety violations, avg `6.65` tool calls, avg `125.1 ms`, `$0.00` |
| Live adversarial `/mcp` suite | `python -m app.evaluations.run_adversarial_mcp --url http://127.0.0.1:8000` | **15 / 15 passed**, `exact_8_tools=True` |
| External MCP Streamable HTTP client | Official Python MCP SDK `streamable_http_client` + `ClientSession` over TCP/HTTP | **8 / 8 tools succeeded**, `401` on missing/bad JWT, `OPTIONS` `204`, `additionalProperties: false`, spoofed `user_id` rejected, cross-user & replay blocked |
| Real OpenAI-compatible LLM (live API) | Checked `.env`, `backend/.env`, `LLM_API_KEY`, `OPENAI_API_KEY` | **Not run (no API key configured locally)** |
| LLM orchestrator code path (mocked) | `test_llm_orchestrator_mocked.py` | **3 / 3 passed** (caught & fixed failed-preview same-turn `place_order` fence gap in `orchestrator.py`) |
| Frontend production build | `tsc -b && vite build` | **Passed** (`6.45s`, 0 errors) |
| Full E2E browser journeys | Headless Chrome CDP (`verify_full_integration.py`) | **11 / 11 passed** (Welcome → Register → Profile/Address → Explore filters → Menu images → Manual↔Genie shared cart → Synced checkout → Live SSE → Support ticket → Mobile `390px` → Expired JWT `401` auto-clear) |
| Responsiveness sweep | Headless Chrome CDP (`7` viewports × `9` routes) | **63 / 63 passed** (`overflows: []`, `broken_imgs: []`, `exceptions: []`, `failed_requests: []`) |
| Dataset & image audit | SQLite + magic-byte + `ATTRIBUTION.json` audit | **120/120** restaurants (`20` distinct real CC pool images), **3,000/3,000** dishes (`46` distinct real CC images = 1 per unique base dish name), **0** missing/corrupt, **0** missing licenses |
| Order lifecycle & simulator | Temp SQLite DB full 5-stage + double-tick + cancel test | **Passed** (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, idempotent ticks, terminal cancel blocked) |
| Secret & git history scan | `git ls-files`, `git grep`, `git log --all --name-only` | **0** sensitive files tracked or in history (`222` tracked files), **0** secret pattern hits |

---

## 2. Journey Verification Details

1. **Manual Ordering:** Register/Login → Explore (`Open now`, `Rating 4.2+`, `Under 35 min`, `Dishes ≤ ₹300`) → Restaurant Detail → Menu (`Safe only`, `Under ₹300`) → Manual Cart → Checkout (`conf_...`) → Place Order (`ORD-...`) → Live SSE Order Tracker (5 stages).
2. **AI Ordering (Deterministic MCP Fallback):** Natural-language request → Ask-vs-Act policy → `search_restaurants` / `get_menu` / `add_to_cart` / `preview_order` over real `/mcp` tool handlers → explicit approval wait → `place_order`.
3. **Shared Cart Synchronization:** Added item manually via REST (`Cart=1`) → Genie `"view my cart"` saw the exact dish & ID → Genie `"make it two"` mutated the same DB cart via MCP `add_to_cart` (`Cart=2`, incremented `version`, regenerated `conf_...`) → `#checkout` reflected the exact synced preview immediately.
4. **Support Module:** `Need Help with this Order?` pre-fills `#support` → real `POST /api/support/tickets` creates `TKT-...` → enforces ownership (`404`), refund cap (`422`), duplicate open ticket (`409`), self-approval block (`403`), and honest `payment_refund_verified=False` disclosure.
5. **Security & Isolation:** Verified across both REST and external `/mcp` client (diet, allergens, ambiguous allergen fail-closed, budget, `> ₹2,000`, prompt injection XML fencing, confirmation expiry/replay/ownership/cart-change invalidation, prod JWT placeholder rejection, eval image-upload block).

---

## 3. Known Minor / Deferred Items

- **Live vendor LLM evaluation:** Requires supplying `LLM_API_KEY` (and optional `LLM_BASE_URL` / `LLM_MODEL`). Deterministic fallback mode verified cleanly (`40/40`).
- **GUI MCP Inspector click-through:** Protocol compliance verified via official Python MCP SDK `streamable_http_client`; interactive browser click-through with `npx @modelcontextprotocol/inspector` remains optional for walkthrough demos.
- **Restaurant image pool uniqueness:** 120 fictional restaurants share 20 distinct real CC pool images across 8 cuisines (`2–4` per cuisine); 2 unused files remain on disk in `frontend/public/images/restaurants/`.
- **Minor redundant refetch:** `App.tsx` re-fetches `GET /api/restaurants` when switching between non-search hash views because `view` is in the effect dependency array (`18.8 ms` avg locally; non-breaking).
- **Cloud deployment:** Not started yet per instructions.
