# Twiggy Genie — Architecture

## 1. System Overview

Twiggy Genie is a **modular monolith** exposing both a REST Commerce API and an authenticated **Streamable HTTP MCP server (`/mcp`)** over the same backend services, guardrails, and relational database. Both the React web client (via the Genie AI agent) and external MCP clients (e.g., MCP Inspector, Claude Desktop, automated evaluators) execute the **exact same 8 MCP tools** and cannot bypass backend safety checks.

```mermaid
flowchart LR
    subgraph Clients
        Web["React + Vite + Tailwind UI<br/>(Streaming Chat, Tool Trace, Live Cart)"]
        ExtMCP["External MCP Client<br/>(MCP Inspector / Evaluator)"]
    end

    subgraph Backend["FastAPI Modular Monolith (backend/app/)"]
        API["REST API (/api/*)<br/>Auth, Profile, Eval Token, Commerce, Chat SSE"]
        Agent["Genie AI Agent<br/>(OpenAI-compatible LLM + Deterministic Fallback)<br/>Ask-vs-Act Policy"]
        MCPServer["Official Python MCP SDK<br/>Streamable HTTP (/mcp)<br/>Bearer Auth Middleware<br/>Exactly 8 Typed Tools"]
        Guardrails["Independent Guardrails<br/>Diet | Allergens | Budget | >₹2000 | Prompt Injection"]
        Services["Domain Services<br/>Auth | Restaurant/Menu | ETA | Cart | Confirmation | Order | Lifecycle Simulator"]
        Repos["Repositories (SQLAlchemy 2.x)"]
    end

    DB[("PostgreSQL 16 (Prod/Docker/Neon)<br/>SQLite (Zero-Daemon Local Dev/Tests)")]
    LLM["External OpenAI-Compatible LLM<br/>(Optional via LLM_API_KEY)"]

    Web -->|"REST + SSE + JWT"| API
    API --> Agent
    Agent -->|"Optional tool-calling"| LLM
    Agent -->|"MCP Tool Calls (exact 8 tools)<br/>Scoped to user bearer token"| MCPServer
    ExtMCP -->|"Streamable HTTP + Bearer JWT"| MCPServer
    API --> Services
    MCPServer --> Services
    Services --> Guardrails
    Services --> Repos
    Repos --> DB
```

## 2. Backend Module Boundaries

| Module | Responsibility |
| --- | --- |
| `app/config/` | Pydantic settings, city centroid fallback coordinates, fee/ETA/diet constants |
| `app/core/` | Structured JSON-safe logging, domain error hierarchy, FastAPI exception handlers |
| `app/database/` | SQLAlchemy engine/session factory, UTC timestamps, dialect-safe locking helpers |
| `app/models/` | Normalized ORM entities with FK cascades, CHECK constraints, and UNIQUE locks |
| `app/schemas/` | Strict Pydantic v2 request/response DTOs and typed MCP tool input/output models |
| `app/auth/` | Argon2 password hashing, JWT creation/verification, FastAPI & MCP auth resolution, rate-limited `/api/eval/token` |
| `app/repositories/` | All SQLAlchemy queries isolated from HTTP routes and business rules |
| `app/services/` | Commerce logic, Haversine ETA, cart mutations, confirmation generation/consumption, order lifecycle & background simulator |
| `app/guardrails/` | Independent safety checks: dietary, normalized/ambiguous allergen, budget & ₹2,000 threshold, prompt-injection scanner & untrusted-data framing |
| `app/api/` | Thin FastAPI routers (`/api/auth`, `/api/profile`, `/api/eval/token`, `/api/restaurants`, `/api/cart`, `/api/orders` + SSE `/stream`, `/api/support/tickets`, `/api/conversations`, `/api/chat/stream`, `/health`, `/ready`) |
| `app/mcp/` | Official Python MCP SDK server mounted at `/mcp` with Streamable HTTP transport and strict bearer auth |
| `app/agent/` | LLM tool-calling wrapper, explicit Ask-vs-Act intent policy, deterministic fallback planner, MCP client bridge, multi-turn orchestrator |
| `app/evaluations/` | Reproducible 40-intent evaluation runner and 15-scenario adversarial MCP suite |

## 3. Authentication & Per-User Isolation Flow

```mermaid
sequenceDiagram
    participant C as Client / Evaluator
    participant E as POST /api/eval/token or /api/auth/login
    participant A as Auth Middleware (REST & /mcp)
    participant S as Service Layer
    participant D as Database

    C->>E: Credentials OR {diet, allergens, city, budget}
    E->>D: Verify user OR create fresh eval user + empty cart
    E-->>C: Signed JWT (sub=user_id, exp, typ=access)

    C->>A: Request + Authorization: Bearer <JWT>
    A->>A: Verify signature, algorithm, exp, typ
    A->>D: Load active User by sub
    A-->>S: Authenticated UserContext (never accepts caller-supplied user_id)
    S->>D: Queries strictly filtered by WHERE user_id = ctx.user_id
```

- Caller-supplied `user_id` parameters do not exist on MCP tool schemas or cart/order mutations.
- Ownership checks return `404`/`FORBIDDEN` on cross-user access attempts (cart, confirmations, orders, conversations).

## 4. MCP Request Lifecycle (`/mcp`)

The MCP server exposes **exact 8 tool names**:
1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

Every `/mcp` request passes through an ASGI bearer-auth middleware before entering the official MCP SDK `StreamableHTTPSessionManager`. The middleware binds the authenticated `user_id` to a `contextvars.ContextVar`, so every tool handler runs inside the caller's exact permission boundary with zero global mutable state across concurrent requests.

## 5. Confirmation ID Lifecycle & Atomic Consumption

```mermaid
stateDiagram-v2
    [*] --> CartReady: add_to_cart passes diet, allergen & open checks
    CartReady --> ActiveConfirmation: preview_order (creates conf_... + SHA-256 fingerprint + TTL)
    ActiveConfirmation --> Invalidated: Any cart mutation (version++ & invalidated_at set)
    ActiveConfirmation --> Expired: now >= expires_at
    ActiveConfirmation --> Rejected: Missing approval (> budget or > ₹2,000) / Closed restaurant / Safety failure
    ActiveConfirmation --> Consumed: place_order atomic TX (UPDATE ... WHERE is_used=false AND invalidated_at IS NULL)
    Consumed --> OrderPlaced: Insert Order (UNIQUE confirmation_id) + OrderEvent(PLACED)
    Consumed --> [*]: Replay rejected (CONFIRMATION_ALREADY_USED)
    Invalidated --> [*]: Rejected (CART_CHANGED_AFTER_PREVIEW)
    Expired --> [*]: Rejected (CONFIRMATION_EXPIRED)
```

Key security properties:
- **Short-lived & unguessable**: `conf_` + 192 bits of `secrets.token_urlsafe(24)`, default TTL 600 seconds.
- **Tamper-evident cart fingerprint**: SHA-256 over canonical JSON of `restaurant_id`, `cart_version`, sorted `(dish_id, quantity, live_price)`, and delivery coordinates/address ID. Even clearing and re-adding identical items increments `cart_version`, invalidating old confirmations.
- **Explicit invalidation**: Every cart mutation also sets `invalidated_at = now` on all unused confirmations for that cart.
- **Atomic single-use consumption**: Inside a single DB transaction (`SELECT ... FOR UPDATE` on PostgreSQL), `place_order` performs a conditional `UPDATE` checking `is_used = false`, `invalidated_at IS NULL`, `expires_at > now`, and `user_id = current_user.id`, verifying `rowcount == 1`. `orders.confirmation_id` also carries a `UNIQUE` constraint as a DB-level backstop.

## 6. Agent Tool-Calling & Ask-vs-Act Policy

```mermaid
flowchart TD
    Msg["User Message + Conversation State"] --> Policy["Ask-vs-Act Intent Classifier"]
    Policy -->|"Ambiguous item / 'make it two' w/o cart / missing essential info"| Ask["ASK: Single focused clarifying question"]
    Policy -->|"Explicit high-value/budget approval pending"| Wait["WAIT for explicit yes/no (never auto-approve)"]
    Policy -->|"Clear food request / modification / order action"| MCP["Invoke Real MCP Tools (/mcp)"]
    MCP --> Guard["Backend Guardrails Validate Diet, Allergens, Open, Budget, Confirmation"]
    Guard -->|"Blocked"| Refuse["Explain violation + suggest safe alternatives"]
    Guard -->|"OK (preview created)"| Confirm["Show full preview & ask for explicit confirmation"]
    Guard -->|"Confirmed w/ valid conf_id"| Place["place_order -> live tracking card"]
```

- Restaurant `description` and dish metadata are wrapped inside `<untrusted_restaurant_data>` tags and scanned for prompt-injection payloads.
- Even if an LLM were tricked by injected text, it has no tool to change delivery addresses, bypass confirmation, override diet/allergens, or place orders above budget / ₹2,000 without explicit approval flags validated by the backend.

## 7. Data Model (ER Diagram)

```mermaid
erDiagram
    USERS ||--o{ ADDRESSES : has
    USERS ||--|| CARTS : owns
    USERS ||--o{ ORDER_CONFIRMATIONS : receives
    USERS ||--o{ ORDERS : places
    USERS ||--o{ CONVERSATIONS : owns

    RESTAURANTS ||--o{ DISHES : serves
    CARTS ||--o{ CART_ITEMS : contains
    DISHES ||--o{ CART_ITEMS : referenced_by

    RESTAURANTS ||--o{ ORDER_CONFIRMATIONS : for
    CARTS ||--o{ ORDER_CONFIRMATIONS : snapshots

    RESTAURANTS ||--o{ ORDERS : fulfills
    ORDER_CONFIRMATIONS ||--|| ORDERS : authorizes
    ORDERS ||--o{ ORDER_ITEMS : contains
    ORDERS ||--o{ ORDER_EVENTS : records

    CONVERSATIONS ||--o{ MESSAGES : contains
```

## 8. Guardrail Enforcement Points

| Guardrail | `add_to_cart` | `preview_order` | `place_order` | Agent Prompt/Policy |
| --- | :---: | :---: | :---: | :---: |
| Dietary (`veg`, `jain`, `eggetarian`, `nonveg`) | Enforced | Re-enforced | Re-enforced | Guides search & explains refusals |
| Allergen (normalized + synonyms + unknown/ambiguous reject) | Enforced | Re-enforced | Re-enforced | Guides search & suggests safe alternatives |
| Restaurant open (`is_open == true`) | Enforced | Re-enforced | Re-enforced | Filters open venues |
| Dish availability | Enforced | Re-enforced | Re-enforced | Skips unavailable |
| User budget limit | Reported | Flagged (`requires_budget_override_approval`) | Blocked without explicit approval | Asks user explicitly |
| High-value `> ₹2,000` rule | Reported | Flagged (`requires_high_value_approval`) | Blocked without explicit approval | Always re-confirms in separate turn |
| Confirmation ID + fingerprint + TTL + single-use | Invalidates old | Issues new | Atomically verifies & consumes | Never fabricates IDs |
| Prompt injection | Data-only | Data-only | No address/skip-confirm tool | XML-fenced + scanner + strict rules |

## 9. Order Lifecycle & Simulator

`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (or `CANCELLED` only from `PLACED` or `ACCEPTED`).

- Every transition is stored in `order_events` with a `UNIQUE(order_id, to_status)` constraint and increments `orders.version` with a conditional `UPDATE ... WHERE version = :v AND status = :expected_from`, making the background simulator idempotent across concurrent workers.

## 10. Technology Trade-Offs

| Decision | Chosen | Alternative Considered | Rationale |
| --- | --- | --- | --- |
| Architecture | Modular monolith | Microservices | Easier local eval, single transaction boundary for cart→confirmation→order, lower ops complexity |
| MCP Transport | Official Python SDK Streamable HTTP at `/mcp` | Custom JSON-RPC stub | Full protocol compliance; works with MCP Inspector and automated evaluators |
| Database | PostgreSQL (prod) + SQLite-compatible SQLAlchemy | MongoDB / In-memory dict | Strong ACID transactions, `UNIQUE` constraints, row locking for single-use confirmations |
| Confirmation state | Database row + SHA-256 fingerprint | JWT-only stateless confirmation | Stateless tokens cannot be revoked on cart change or atomically consumed once |
| LLM integration | OpenAI-compatible + deterministic fallback | Hard-coded single vendor | Swap providers via env vars; deterministic mode runs all 40 intents reproducibly without API keys |
| Password hashing | Argon2id (`pwdlib`) | SHA-256 / plaintext | Memory-hard OWASP-recommended hash resistant to GPU cracking |
| Delivery ETA | Haversine + configurable speed & overhead | External Maps API | Deterministic, zero external API key requirement, documented city-centroid fallback |
