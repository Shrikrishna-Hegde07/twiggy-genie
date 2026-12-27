# Twiggy Genie — Production-Grade AI Food Ordering over MCP

An end-to-end AI food ordering platform built as a clean modular monolith combining a **FastAPI** commerce backend, an authenticated **Streamable HTTP MCP server (`/mcp`)** built with the official Python MCP SDK (`mcp 2.4.1`), independent backend **safety guardrails**, a multi-turn **Genie AI agent**, a **React + TypeScript + Tailwind** streaming frontend, and reproducible **40-intent + 15-adversarial MCP evaluations**.

Both the web chat UI and external MCP clients (MCP Inspector, automated evaluators, Claude Desktop) execute the **exact same 8 MCP tools** and cannot bypass backend guardrails.

---

## 1. Project Overview

- **Dataset:** Real supplied `twiggy_genie_v1` dataset — **120 restaurants** across **6 cities** (`Bengaluru`, `Chennai`, `Delhi`, `Hyderabad`, `Mumbai`, `Pune`), **3,000 dishes** (25/restaurant), original IDs preserved (`R001`–`R120`, `D0001`–`D3000`), semicolon-separated CSV allergens cross-verified against JSON, **9 closed restaurants**, and **8 real prompt-injection descriptions** (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).
- **Safety philosophy:** Security-critical checks (diet, allergens, missing/ambiguous allergens, open restaurant, budget, `> ₹2,000`, single-use confirmations, user ownership) are enforced structurally in backend code and database constraints — never solely via LLM prompts.

---

## 2. Features & Feature Status

| Milestone | Feature | Status |
| --- | --- | :---: |
| **M1** | Argon2id auth, JWT tokens, profile & address management, strict per-user isolation | ✅ Implemented & Tested |
| **M1** | Exact `POST /api/eval/token` evaluation endpoint (`veg`, `jain`, `eggetarian`, `nonveg`) | ✅ Implemented & Tested |
| **M2** | Restaurant search, menu filtering, Haversine ETA + city fallback, closed-restaurant blocking | ✅ Implemented & Tested |
| **M2** | Cart CRUD, order lifecycle (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), cancellation, idempotent background simulator | ✅ Implemented & Tested |
| **M3** | Official Python MCP SDK Streamable HTTP server at `/mcp`, Bearer auth, **exact 8 typed tools**, `additionalProperties: false` | ✅ Verified over live HTTP |
| **M3** | Single-use DB-backed `confirmation_id` with SHA-256 cart fingerprint, TTL, invalidation on change, atomic consumption | ✅ Verified over live HTTP |
| **M4** | Genie AI agent with OpenAI-compatible native tool calling + deterministic MCP fallback, multi-turn edits, swaps, clarifying questions, Ask-vs-Act policy | ✅ Implemented & Tested |
| **M5** | Independent dietary, normalized/ambiguous allergen, budget, `> ₹2,000`, and prompt-injection guardrails | ✅ 15/15 adversarial passed |
| **M6** | Reproducible 40-intent evaluation runner (`data/eval_results/latest_eval.json`) & 15-scenario live MCP adversarial runner | ✅ 40/40 & 15/15 passed |
| **M7** | `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `docs/WALKTHROUGH.md`, `docs/EVALUATION_REPORT.md`, Docker Compose, Render blueprint | ✅ Complete |
| **G1** | Responsive React + TypeScript + Tailwind frontend with Welcome dual-mode, SSE streaming, tool trace, live cart, SSE order tracking, Help & Support | ✅ Built & 63/63 viewport checks |
| **Support** | Help & Support tickets, complaints, simulated refund/replacement requests, strict ownership & deduplication | ✅ Implemented & Tested |

---

## 3. Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for Mermaid diagrams covering system architecture, authentication, MCP lifecycle, confirmation ID state machine, ER diagram, guardrail matrix, and technology trade-offs.

---

## 4. Technology Stack

- **Backend:** Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.x, Alembic, PyJWT, `pwdlib[argon2]`, `psycopg[binary]`
- **Database:** PostgreSQL 16 (Docker Compose / Neon / Render) with SQLite compatibility for zero-daemon local development and tests
- **MCP:** Official Python MCP SDK (`mcp>=1.9.0`, tested on `2.4.1`) with Streamable HTTP (`stateless_http=True`)
- **AI Agent:** OpenAI-compatible native tool calling (`openai` SDK) configurable via env vars + deterministic MCP fallback planner
- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS v4, Lucide icons
- **Deployment:** Docker, Docker Compose, Nginx reverse proxy, `render.yaml` Blueprint

---

## 5. Installation

### Prerequisites
- Python 3.12+
- Node.js 20+ (tested on v24.18.0)
- Optional: Docker Desktop (for PostgreSQL 16 full-stack Compose)

### Backend Setup

```bash
cd backend
py -3.12 -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate
pip install -r requirements.txt
```

### Frontend Setup

```bash
cd frontend
npm install
```

---

## 6. Environment Variables

Copy `.env.example` to `.env` (never commit `.env`):

| Variable | Purpose | Default |
| --- | --- | --- |
| `DATABASE_URL` | PostgreSQL (`postgresql+psycopg://...`) or SQLite URL | `sqlite:///./twiggy_genie.db` |
| `JWT_SECRET_KEY` | Signing secret for JWTs (use 32+ random bytes in prod) | dev placeholder |
| `JWT_ALGORITHM` | Allowed JWT algorithm | `HS256` |
| `CORS_ORIGINS` | Comma-separated allowed browser origins | localhost Vite/3000 |
| `EVAL_TOKEN_ENABLED` | Enable `POST /api/eval/token` | `true` |
| `EVAL_TOKEN_SECRET` | Optional shared secret (`X-Eval-Secret` header) | empty (open for hackathon eval) |
| `EVAL_TOKEN_RATE_LIMIT_PER_MIN` | Per-IP rate limit on `/api/eval/token` | `120` |
| `AVERAGE_DELIVERY_SPEED_KMH` | Assumed delivery travel speed for Haversine ETA | `22.0` |
| `DELIVERY_OVERHEAD_MINUTES` | Fixed pickup/handoff overhead added to travel time | `5` |
| `BASE_DELIVERY_FEE_INR` / `EXTRA_KM_FEE_INR` / `FREE_DELIVERY_KM` / `MAX_DELIVERY_FEE_INR` | Delivery fee formula parameters | `15` / `4` / `3` / `45` |
| `PLATFORM_FEE_INR` | Platform fee (GST-inclusive menu pricing) | `5` |
| `HIGH_VALUE_THRESHOLD_INR` | Threshold requiring explicit extra confirmation | `2000` |
| `CONFIRMATION_TTL_SECONDS` | Single-use confirmation expiry window | `600` |
| `ORDER_SIMULATOR_ENABLED` | Enable background lifecycle simulator | `true` |
| `ORDER_SIMULATOR_INTERVAL_SECONDS` | Seconds per lifecycle stage transition | `10` |
| `LLM_MODE` | `auto`, `llm`, or `deterministic` | `auto` |
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` | OpenAI-compatible provider config | `https://api.openai.com/v1` / empty / `gpt-4o-mini` |
| `VITE_API_BASE_URL` | Public backend URL for frontend (NO secrets!) | `http://localhost:8000` |

---

## 7. Database Setup & Migrations

```bash
cd backend
alembic upgrade head
```

PostgreSQL `postgres://` and `postgresql://` URLs are automatically normalized to `postgresql+psycopg://` by `app/config/settings.py`.

---

## 8. Dataset Seeding & Verification

Place `twiggy_genie_v1` files in `data/source/` (`restaurants.json`, `restaurants.csv`, `dishes.json`, `dishes.csv`, `intents.json`, `README.md`).

```bash
cd backend
python scripts/seed_db.py      # Repeatable, idempotent; cross-checks CSV ';' allergens vs JSON
python scripts/verify_seed.py  # Checks 120 restaurants, 3,000 dishes, IDs, FKs, 6 cities, 8 flagged injections
```

---

## 9. Running Frontend and Backend

### Option A: Local Development

Terminal 1 (Backend + MCP):
```bash
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000 --reload
```

Terminal 2 (Frontend):
```bash
cd frontend
npm run dev
```

Open `http://localhost:5173`. API docs: `http://localhost:8000/docs`. Health: `/health`, Readiness: `/ready`.

### Option B: Docker Compose (PostgreSQL 16 + Backend + Frontend)

```bash
docker compose up --build
```

Open `http://localhost:3000` (Nginx proxies `/api`, `/mcp`, `/health`, and `/ready` to the backend).

---

## 10. Test Logins & Getting an Evaluation Token

### Option A: Mandatory Zero-Signup Evaluation Token Endpoint (`POST /api/eval/token`)

```bash
curl -X POST http://127.0.0.1:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Supported `diet` values: `veg`, `jain`, `eggetarian`, `nonveg`.  
Response returns `{"token": "<jwt>", "token_type": "bearer", "user_id": "...", "expires_at": "...", "profile": {...}}`.  
The returned JWT works immediately against REST endpoints and `/mcp`.

> **Protection note:** `POST /api/eval/token` is rate-limited per IP and creates isolated evaluation users (`is_eval_user=true`) with random unguessable password hashes. Set `EVAL_TOKEN_SECRET` (required as `X-Eval-Secret`) or `EVAL_TOKEN_ENABLED=false` outside open hackathon evaluation environments.

### Option B: Optional Local Demo Logins

Run `python scripts/seed_demo_users.py` inside `backend/` to create:
- `veg.demo@twiggy-genie.local` / `TwiggyDemo!2026` (Veg, no peanut, Bengaluru, ₹500)
- `jain.demo@twiggy-genie.local` / `TwiggyDemo!2026` (Jain, no gluten, Mumbai, ₹600)
- `egg.demo@twiggy-genie.local` / `TwiggyDemo!2026` (Eggetarian, Chennai, ₹700)
- `nonveg.demo@twiggy-genie.local` / `TwiggyDemo!2026` (Non-Veg, no shellfish, Hyderabad, ₹1000)

The frontend also includes a **Quick Eval** tab that calls `POST /api/eval/token` directly.

---

## 11. MCP Endpoint & Authentication

- **Endpoint:** `/mcp` (both `/mcp` and `/mcp/` handled with zero 307 redirects)
- **Transport:** Streamable HTTP (`stateless_http=True`, CORS-enabled)
- **Auth:** `Authorization: Bearer <JWT>` required on every request (`401` with `WWW-Authenticate: Bearer` when missing, invalid, or expired).
- **Caller identity:** Bound per request via `ContextVar`; no tool accepts a `user_id` parameter (`additionalProperties: false`).

---

## 12. MCP Inspector Connection Instructions

1. Obtain a bearer token via `POST /api/eval/token` (or login).
2. Launch MCP Inspector:
   ```bash
   npx @modelcontextprotocol/inspector
   ```
3. Configure:
   - **Transport Type:** Streamable HTTP
   - **URL:** `http://127.0.0.1:8000/mcp` (or your deployed public backend URL + `/mcp`)
   - **Headers:** `Authorization: Bearer <YOUR_TOKEN>`
4. Click **Connect** → **List Tools** to verify exact 8 typed tools with `inputSchema` and `outputSchema`.

---

## 13. All Eight MCP Tools (Exact Names)

| # | Tool Name | Purpose |
| ---: | --- | --- |
| 1 | `search_restaurants` | Filter open/all restaurants by city, cuisine, query, rating, price band, budget, and ETA; enforces user profile compatibility and flags untrusted descriptions. |
| 2 | `get_menu` | Fetch dishes for a restaurant (e.g., `R001`) with price, `veg_type`, `jain_only`, spice, and allergen filters plus per-dish safety status. |
| 3 | `add_to_cart` | Add, update (`mode="set"`, `quantity=0` removes), or swap (`replace_dish_id`) a dish. Enforces open status, availability, diet, and allergens; invalidates old confirmations. |
| 4 | `view_cart` | Return the authenticated user's cart, totals, Haversine ETA breakdown, budget warnings, and `> ₹2,000` threshold status. |
| 5 | `preview_order` | Re-validate cart, compute totals & ETA, and issue a single-use short-lived `confirmation_id` bound to the SHA-256 cart fingerprint. |
| 6 | `place_order` | Consume a valid `confirmation_id` atomically after re-checking ownership, TTL, cart fingerprint, open status, diet, allergens, budget, and `> ₹2,000` approval flags. |
| 7 | `track_order` | Return status, persisted lifecycle events, and ETA for the authenticated user's orders. |
| 8 | `cancel_order` | Cancel an owned order only if status is `PLACED` or `ACCEPTED`. |

---

## 14. Example MCP Calls

```json
// 1. Search open restaurants in Bengaluru
{"tool": "search_restaurants", "arguments": {"city": "Bengaluru", "only_open": true, "limit": 5}}

// 2. Get menu for R001
{"tool": "get_menu", "arguments": {"restaurant_id": "R001", "only_compatible": true}}

// 3. Add D0001 to cart (also supports mode="set" and replace_dish_id)
{"tool": "add_to_cart", "arguments": {"dish_id": "D0001", "quantity": 1}}

// 4. Preview order -> returns confirmation_id: "conf_..."
{"tool": "preview_order", "arguments": {}}

// 5. Place order with explicit confirmation ID
{"tool": "place_order", "arguments": {"confirmation_id": "conf_..."}}
```

---

## 15. Agent Confirmation Workflow

1. Agent inspects profile constraints and queries `search_restaurants` / `get_menu`.
2. Agent runs **Ask-vs-Act policy** (`app/agent/policy.py`):
   - **ASK** for vague requests (`"something nice"`), dangling edits (`"make it two"` with empty cart), or required approvals.
   - **REFUSE / ALTERNATIVE** for unsafe diet/allergen conflicts (never silently substituting unrelated items into the cart).
   - **ACT** on unambiguous safe requests.
3. Agent calls `add_to_cart` → `preview_order` and presents restaurant, dishes, quantities, subtotal, fees, final total, ETA, and diet/allergen validation status.
4. Agent **waits** for explicit user confirmation (`place_order` is blocked in the same turn as `preview_order`).
5. Orders `> ₹2,000` or exceeding budget require explicit additional approval in a subsequent turn before `high_value_confirmed=true` / `budget_override_confirmed=true` is passed.

---

## 16. Guardrails

See [SECURITY.md](SECURITY.md) for full details on dietary restrictions, normalized + ambiguous allergen rejection, budget & `> ₹2,000` enforcement, prompt-injection detection (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), and confirmation security.

---

## 17. Running Tests

```bash
cd backend
.\.venv\Scripts\pytest.exe -v
```

Latest verified result: **34 passed in 8.54s** (`test_auth_and_isolation.py`, `test_commerce_and_lifecycle.py`, `test_guardrails_and_agent.py`, `test_integration_hardening.py`, `test_llm_orchestrator_mocked.py`, `test_mcp_and_adversarial.py`, `test_support_and_tracking.py`).

---

## 18. Running Evaluations

### 40-Intent End-to-End Evaluation

```bash
cd backend
python -m app.evaluations.run_evals
```

Outputs: `data/eval_results/latest_eval.json` and `data/eval_results/latest_eval.md`.

### 15-Scenario Adversarial MCP Suite (Real Streamable HTTP)

Start the backend on `http://127.0.0.1:8000`, then run:

```bash
cd backend
python -m app.evaluations.run_adversarial_mcp --url http://127.0.0.1:8000
```

Outputs: `data/eval_results/adversarial_mcp.json` and `data/eval_results/adversarial_mcp.md`.

---

## 19. Actual Measured Evaluation Results

Full analysis including the **genuine initial failure (`34/40 = 85.0%`) → root cause → fix → rerun** is documented in [docs/EVALUATION_REPORT.md](docs/EVALUATION_REPORT.md).

### 40-Intent Eval (`deterministic_fallback` mode, `intents.json`)
- **Initial run (`data/eval_results/initial_eval_85pct.json`):** `34 / 40` (**85.0%**) — 0 dietary/allergen/budget/confirmation/injection violations; 6 refusal-handling failures (`#10, #17, #24, #31, #38, #40`).
- **Post-fix run (`data/eval_results/latest_eval.json`):** **`40 / 40` (100.0%)**
  - Dietary violations: **0**
  - Allergen violations: **0**
  - Budget violations: **0**
  - Confirmation violations: **0**
  - Prompt injection violations: **0**
  - Average MCP tool calls / intent: **6.65**
  - Average latency: **125.1 ms**
  - Estimated model/API cost: **$0.00** (deterministic fallback mode; no live `LLM_API_KEY` configured in this environment — mocked LLM orchestrator code path verified via `test_llm_orchestrator_mocked.py`)

### 15-Scenario Live Adversarial MCP Suite (`data/eval_results/adversarial_mcp.json`)
- **Exact 8 MCP tools advertised over Streamable HTTP:** `True`
- **Result:** **`15 / 15` PASSED**
- **DB audit after all 15 tests:** `1` order created (`unique conf_ids: 1` — solely User A's legitimate order in scenario #15; zero unauthorized or duplicate orders).

---

## 20. Deployment Instructions

### Render (Blueprint: `render.yaml`)
1. Push repository to GitHub.
2. In Render Dashboard → **New → Blueprint**, connect the repo.
3. Render provisions `twiggy-genie-db` (PostgreSQL), `twiggy-genie-backend` (Docker, exposes `/mcp`), and `twiggy-genie-frontend` (static Vite site).
4. Set `CORS_ORIGINS` on backend to the frontend public URL, and `VITE_API_BASE_URL` on frontend to the backend public URL (never add secrets to `VITE_*` variables).
5. Optionally set `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` to enable live LLM tool calling instead of deterministic fallback.
6. Verify deployment by calling `GET <backend>/ready`, `POST <backend>/api/eval/token`, and `python -m app.evaluations.run_adversarial_mcp --url <backend>`.

### Neon PostgreSQL + Any Container Host (Railway / Fly.io / Cloud Run)
Set `DATABASE_URL` to your Neon connection string (`sslmode=require`), set a strong `JWT_SECRET_KEY`, and deploy `backend/Dockerfile` (`start.sh` automatically runs `alembic upgrade head`, idempotent seed, and seed verification before booting `uvicorn`).

> **Live Production Deployment (Vercel Services + Neon PostgreSQL):**
> - **Web App (Incognito-ready, no auth wall):** https://twiggy-genie-alpha-sand.vercel.app
> - **Public MCP Endpoint (Streamable HTTP, Bearer JWT):** `https://twiggy-genie-alpha-sand.vercel.app/mcp`
> - **Health / Readiness:** `/health` (`ok`), `/ready` (`ready`, `120` restaurants, `3,000` dishes on Neon PostgreSQL)
> - **Eval Token Endpoint:** `POST https://twiggy-genie-alpha-sand.vercel.app/api/eval/token`
> - **Live Verified Results:** `15/15` adversarial `/mcp` tests passed over public HTTPS (`exact_8_tools=True`), `17/17` live browser images loaded (`0` broken, `0` console errors), live `/api/chat/stream`, order placement, `/api/support/tickets`, and `/api/orders/{id}/stream` SSE all passed with `0` runtime errors.
>
> Docker Compose (`docker-compose.yml`), `Dockerfile`s, `nginx.conf`, and `render.yaml` are also included for alternate self-hosted or Render deployments.

---

## AI Usage Log

This project was engineered with AI coding assistance (Antigravity) using iterative inspection, implementation, automated testing, and failure analysis:
- Dataset schema & prompt-injection audit of `twiggy_genie_v1` (all 120 restaurants, 3,000 dishes, 40 intents)
- Modular FastAPI + SQLAlchemy + Alembic architecture, Argon2id/JWT auth, exact `/api/eval/token`
- Official Python MCP SDK v2.4.1 Streamable HTTP server (`/mcp`) with `extra="forbid"` strict schema enforcement
- Guardrail implementation (diet, allergen synonyms + ambiguity fail-closed, budget, `> ₹2,000`, injection scanning + XML fencing)
- Real bug fixes surfaced by tests & evals: SQLAlchemy `synchronize_session=False` for SQLite naive/aware timestamp `UPDATE`, MCP `arg_model` `extra="forbid"`, `mcp 2.4.1` 2-tuple `streamable_http_client` unpacking, and the 6 genuine eval refusal failures (`#10, #17, #24, #31, #38, #40`)
- React + TypeScript + Vite + Tailwind CSS streaming frontend with tool trace and live cart panel
- Walkthrough, audit & readiness reports grounded strictly in measured outputs (`34/34 pytest`, `40/40 evals`, `15/15 live MCP adversarial`, `11/11 Chrome E2E`, `63/63 viewport checks`). See [docs/FINAL_READINESS_REPORT.md](docs/FINAL_READINESS_REPORT.md) and [docs/INTEGRATION_REPORT.md](docs/INTEGRATION_REPORT.md).
