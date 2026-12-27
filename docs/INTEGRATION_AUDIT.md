# Twiggy Genie — Full-Stack Integration Audit

**Audit Date:** 2026-12-27  
**Repository:** `c:\Accio` (`https://github.com/Shrikrishna-Hegde07/twiggy-genie`)  
**Audited Commit:** `27ae123` (local `main`, pre-deployment)  
**Scope:** End-to-end local frontend ↔ backend ↔ `/mcp` ↔ database integration (deployment intentionally deferred).

---

## 1. Runtime Entry Points & Environment

| Layer | Framework / Entry Point | Local Dev Port | Notes |
| --- | --- | --- | --- |
| Frontend | React 18 + TypeScript + Vite 6 + Tailwind v4 (`frontend/src/main.tsx` → `App.tsx`) | `127.0.0.1:5173` | Listening (`PID 19756` during audit). Hash-based routing (`#welcome`, `#home`, `#explore`, `#search`, `#genie`, `#restaurant/:id`, `#cart`, `#checkout`, `#confirmation`, `#orders`, `#support`, `#profile`, `#settings`). |
| Backend | FastAPI + SQLAlchemy 2.x + Alembic (`backend/app/main.py`) | `127.0.0.1:8000` | Listening (`PID 43884` during audit). Mounts REST routers + `AuthenticatedMCPRoute` at `/mcp` + `/uploads` static mount. |
| MCP Server | Official Python MCP SDK (`mcp 2.4.1`, `MCPServer`, Streamable HTTP, stateless) | `127.0.0.1:8000/mcp` | Exact 8 tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`. |
| Database | SQLite WAL (`backend/twiggy_genie.db`) locally; PostgreSQL (`psycopg` v3) in Docker/prod | Local file | Verified seeded: **120 restaurants**, **3,000 dishes**, **120/120 restaurant `image_url` (`20` distinct real CC images)**, **3,000/3,000 dish `image_url` (`46` distinct real CC images)**. |
| Env Config | Root `.env.example` exists; **no root `.env` or `frontend/.env.example`** | — | Vite proxy forwards `/api`, `/health`, `/ready`, `/mcp` → `127.0.0.1:8000`, **but omits `/uploads`**. |

---

## 2. Existing Backend Modules & API Inventory

### Auth, Profile & Health (`backend/app/api/health.py`, `backend/app/api/auth.py`)
- `GET /health` — service status, MCP tool list, `llm_mode` (`deterministic_fallback` when `LLM_API_KEY` unset)
- `GET /ready` — DB `SELECT 1` + seed count check (`120`/`3,000`)
- `POST /api/auth/register` — Argon2id hash (`pwdlib`), creates user + returns JWT (`HS256`) + `user`
- `POST /api/auth/login` — verifies Argon2id password, returns JWT + `user`
- `POST /api/eval/token` — creates fresh isolated eval user (`is_eval_user=True`), returns `{ token, user_id, expires_at, profile }` (rate-limited, optional `X-Eval-Secret`)
- `GET /api/profile` — authenticated profile + addresses
- `PUT|PATCH /api/profile` — update `full_name`, `diet`, `allergens`, `city`, `default_budget`
- `GET /api/profile/addresses` — list owned addresses
- `POST /api/profile/addresses` — create owned address (`is_verified=False` honestly)
- `DELETE /api/profile/addresses/{address_id}` — delete owned address

### Commerce (`backend/app/api/commerce.py`)
- `GET /api/restaurants` — filters: `query`, `city`, `cuisine`, `only_open`, `min_rating`, `max_price_band`, `max_budget`, `max_eta_minutes`, `respect_user_constraints`, `limit`
- `GET /api/restaurants/{restaurant_id}` — single restaurant summary + ETA + injection scan
- `POST /api/restaurants/{restaurant_id}/image` — JPEG/PNG/WebP magic-byte validated upload (≤ 5 MB)
- `GET /api/restaurants/{restaurant_id}/menu` — filters: `query`, `min_price`, `max_price`, `veg_type`, `jain_only`, `min_spice`, `max_spice`, `exclude_allergens`, `only_compatible`
- `GET /api/cart` — returns live cart + fees + Haversine ETA + budget/high-value flags
- `POST /api/cart/items` — add / set / swap (`replace_dish_id`) with diet, allergen, open-restaurant & availability enforcement
- `PATCH /api/cart/items/{dish_id}` — update quantity (`0` removes)
- `DELETE /api/cart/items/{dish_id}` — remove single item
- `DELETE /api/cart` — clear cart & invalidate active confirmations
- `POST /api/orders/preview` — full re-validation + SHA-256 `cart_fingerprint` + single-use `confirmation_id` (`conf_...`)
- `POST /api/orders` — atomic single-use confirmation consumption + re-checks + order creation + cart clear
- `GET /api/orders` — list owned orders with items & lifecycle events
- `GET /api/orders/{order_id}` — get single owned order
- `GET /api/orders/{order_id}/stream` — authenticated SSE stream emitting persisted order snapshots with `request.is_disconnected()` guard
- `POST /api/orders/{order_id}/cancel` — cancel owned order in `PLACED` / `ACCEPTED` state

### Genie AI & Conversations (`backend/app/api/chat.py`, `backend/app/agent/`)
- `GET /api/conversations`, `POST /api/conversations`, `GET /api/conversations/{id}`, `DELETE /api/conversations/{id}`
- `POST /api/chat/stream` — SSE stream (`meta`, `tool_start`, `tool_result`, `ui_payload`, `token`, `done`) routed strictly through `AgentMCPBridge` → `invoke_mcp_tool_for_user` (exact same 8 MCP tools)

### Help & Support (`backend/app/api/support.py`)
- `POST /api/support/tickets`, `GET /api/support/tickets`, `GET /api/support/tickets/{id}`, `PATCH /api/support/tickets/{id}`
- Enforces order ownership, refund cap `≤ order.total`, duplicate active-ticket rejection (`409`), customer self-approval block (`403`), and simulated-resolution honesty (`payment_refund_verified=False`).

### Database Models & Relationships
- `User` 1─N `Address` (cascade delete)
- `User` 1─1 `Cart` 1─N `CartItem` → `Dish` → `Restaurant`
- `OrderConfirmation` binds `user_id`, `cart_id`, `cart_version`, `cart_fingerprint`, `total`, `expires_at`, `is_used`, `invalidated_at`
- `Order` (`UNIQUE(confirmation_id)`) 1─N `OrderItem`, `Order` 1─N `OrderEvent`
- `Conversation` 1─N `Message`
- `SupportTicket` 1─N `SupportTicketEvent` (`user_id` + `order_id` FK)

### Guardrails (`backend/app/guardrails/`)
- `diet.py` (`veg`, `jain`, `eggetarian`, `nonveg`)
- `allergens.py` (canonical synonym map, plural normalization, ambiguous/unverified fail-closed check, dish-name defense-in-depth regex)
- `budget.py` (user budget + ₹2,000 high-value explicit approval gates)
- `injection.py` (8 regex rules + sentence stripping + `<untrusted_data>` XML escaping)

### Existing Tests
- `backend/app/tests/`: `test_auth_and_isolation.py`, `test_commerce_and_lifecycle.py`, `test_guardrails_and_agent.py`, `test_mcp_and_adversarial.py`, `test_support_and_tracking.py` (25 tests, all passing at `27ae123`).
- Evaluations: `run_evals.py` (40/40 deterministic fallback), `run_adversarial_mcp.py` (15/15 live `/mcp`).

---

## 3. Existing Frontend Modules

- `src/api/client.ts` — centralized API helper + `subscribeOrderStream` + `streamChat`
- `src/App.tsx` — state coordinator, hash router, shared cart/order/chat sync, toast notifications
- `src/components/`: `Header`, `Footer`, `MobileNavigation`, `ThemeSelector`, `BrandLogo`, `WelcomeChoice`, `AuthModal`, `SearchBar`, `FoodCategory`, `RestaurantCard`, `RestaurantDetails`, `MenuSection`, `DishCard`, `SmartFoodImage`, `CartDrawer`, `CheckoutPage`, `OrderConfirmationPage`, `OrderTracker`, `GenieChat`, `ToolTrace`, `SupportPage`, `ProfileModal`, `SettingsPage`
- `src/lib/media.ts` — category/hero constants + dish/restaurant image fallback helpers
- `src/types/index.ts` — TypeScript interfaces aligned with backend Pydantic schemas

---

## 4. Concrete Audit Findings (Real Gaps & Weaknesses)

### A. Centralized API Client & Config
1. **No request timeout (`AbortController`)** in `request()`, `streamChat()`, or `subscribeOrderStream()` — hung backend requests freeze UI spinners indefinitely.
2. **No network-error normalization** — `TypeError: Failed to fetch` / offline errors bubble up raw instead of a structured `ApiError(status=0, code="NETWORK_ERROR", message=...)`.
3. **No global `401` / expired-token handler** — `App.tsx` only clears stale tokens on initial `getProfile()` boot call; mid-session `401` responses leave the user stuck signed in with failing requests.
4. **Missing `encodeURIComponent()`** on path params in `deleteAddress`, `updateCartItem`, `removeCartItem`, `cancelOrder`, `getConversation`, `deleteConversation`, `getSupportTicket`, `updateSupportTicket`.
5. **Silent failure in `subscribeOrderStream()`** — returns silently on `!resp.ok || !resp.body` without reporting errors or invoking `401` expiration handling.
6. **`streamChat()` does not handle `event: error`** (and backend `stream_agent_turn()` lacks a `try/except` emitting `event: error` on unexpected failures).
7. **Missing `frontend/.env.example`** documenting `VITE_API_BASE_URL`, and **`vite.config.ts` omits `/uploads` proxy**.
8. **Unused `client.ts` methods**: `getRestaurant`, `removeCartItem`, `createConversation`, `updateSupportTicket` (note: `removeCartItem` is functionally covered by `updateCartItem(qty=0)`).
9. **Relative `/uploads/...` URLs** returned by backend `image_url` are not prefixed with `VITE_API_BASE_URL` when frontend and backend run on separate origins.

### B. Authentication & Profile Integration
10. **Incomplete logout cleanup** in `App.tsx` — `handleLogout()` does not clear `supportDraft`, `lastConfirmedOrder`, `activeRestaurantId`, `menu`, `activeConvId`, or `cartDrawerOpen`.
11. **`ProfileModal.tsx` (`ProfileView`) missing `full_name` edit, `area`/`pincode` fields, and `try/catch` on `addAddr`/`delAddr`** — errors in `delAddr` cause unhandled promise rejections; errors in `addAddr` fail without displaying a clear message.
12. **Silent `catch {}` in `App.tsx`**: `handleCityChange` swallows backend errors; `handleUpdateQty`, `handleClearCart`, `handleRefreshOrders`, `handleSelectConversation`, `handleDeleteConversation`, and `SupportPage` (`loadTickets`, `openTicket`) lack complete user-facing error handling.

### C. Restaurant, Menu, Filter & Image Integration
13. **Missing filter controls in `Explore`**: backend supports `min_rating`, `max_budget`, and `max_eta_minutes`, none of which were exposed in the `Explore` UI.
14. **Duplicate client-side filtering in `MenuSection.tsx`**: dishes are filtered in `useMemo` instead of querying `GET /api/restaurants/{id}/menu` (fast for 25 dishes, but omits allergen-exclusion filter and backend-verified filter parity). Worth documenting clearly and adding an allergen-exclude chip + optional backend filter test.
15. **`SmartFoodImage.tsx` sticky error state**: `failed` state never resets when `src` changes (`useEffect(() => setFailed(false), [src])` missing).

### D. Shared Cart, Preview & Live Tracking
16. **Stale approval checkbox state**: in both `CartContent` (`CartDrawer.tsx`) and `CheckoutPage.tsx`, `highValueChecked` / `budgetChecked` are NOT reset when `activePreview?.confirmation_id` changes (e.g., after cart modification via Genie or manual controls).
17. **Optimistic SSE badge in `OrderTracker.tsx`**: `setStreamConnected(true)` runs before `fetch()` succeeds, so a failed/401 SSE request briefly displays `"Live SSE"`.
18. **Backend availability indicator**: no persistent offline/backend-unavailable banner when initial or ongoing requests fail with `NETWORK_ERROR`.

### E. Backend Security & Error-Handling Hardening
19. **Over-permissive `POST /api/restaurants/{restaurant_id}/image`** — any authenticated account (including ephemeral `is_eval_user` accounts!) can overwrite any restaurant's `image_url`, and `image_attribution` publicly leaks `current_user.email`! Must restrict upload to authorized non-eval admin/owner accounts (or disabled/gated by `ALLOW_DEMO_IMAGE_UPLOAD` flag) and never expose uploader emails publicly.
20. **Missing catch-all 500 JSON handler** in `backend/app/core/exceptions.py` — unhandled exceptions return plain text instead of structured JSON `{"error": true, "code": "INTERNAL_ERROR", ...}`.
21. **Weak default `JWT_SECRET_KEY` accepted in production** — `Settings` should reject placeholder/short secrets when `ENVIRONMENT=production`.

---

## 5. Prioritized Integration Plan & Resolution Status

1. **Phase 2 — Centralized API Client & Config (✅ Completed in `88066ee`):** Hardened `frontend/src/api/client.ts` (timeouts, `ApiError` status mapping for 400/401/403/404/409/422/500/network, global `onUnauthorized` hook, `encodeURIComponent`, `resolveMediaUrl`, `streamChat` error event, `subscribeOrderStream` `onOpen`/error handling), added `frontend/.env.example`, added `/uploads` proxy to `vite.config.ts` and `nginx.conf`.
2. **Phase 3 — Backend Security & Auth Integration (✅ Completed):** Added catch-all 500 JSON handler, production JWT secret guard (hardened against `replace-with-`/`before-prod`), restricted restaurant image upload (blocked `is_eval_user` & removed public email leak), added `event: error` guard and hardened same-turn `place_order` fence in `orchestrator.py`, updated `ProfileModal.tsx` (`full_name`, `area`, `pincode`, full error handling), fixed `App.tsx` global 401 handler, clean logout reset, and user-facing error handling.
3. **Phase 4 — Restaurant, Menu & Image Integration (✅ Completed):** Exposed `min_rating`, `max_budget`, and `max_eta_minutes` filters in `Explore`, added `Under ₹300` chip in `MenuSection`, fixed `SmartFoodImage` `src` reset, and routed relative `/uploads/...` URLs through `resolveMediaUrl()`.
4. **Phase 5–14 — Verification & Documentation (✅ Completed locally):** Reset approval checkboxes on `confirmation_id` change in `CartDrawer` & `CheckoutPage`, fixed `OrderTracker` SSE `onOpen` state, wired `SupportPage` `try/catch`, verified `34/34 pytest`, `40/40` deterministic fallback evals, `15/15` live `/mcp` adversarial, `8/8` external MCP SDK calls, `11/11` Chrome E2E, and `63/63` 7-viewport checks. See [INTEGRATION_REPORT.md](INTEGRATION_REPORT.md) and [FINAL_READINESS_REPORT.md](FINAL_READINESS_REPORT.md).
