import type {
  Address,
  Cart,
  ConversationDetail,
  ConversationSummary,
  DietType,
  IssueCategory,
  MenuResponse,
  Order,
  OrderPreview,
  RestaurantSummary,
  SupportRequestType,
  SupportTicket,
  UserProfile,
} from "../types";

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const DEFAULT_TIMEOUT_MS = 20_000;
const STREAM_CONNECT_TIMEOUT_MS = 30_000;

export class ApiError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  get isNetworkError(): boolean {
    return this.status === 0 || this.code === "NETWORK_ERROR" || this.code === "TIMEOUT";
  }
}

type UnauthorizedHandler = (error: ApiError) => void;
let onUnauthorizedHandler: UnauthorizedHandler | null = null;

/** Register a centralized handler invoked whenever an authenticated call receives 401. */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  onUnauthorizedHandler = handler;
}

/** Resolve relative backend media URLs (e.g. /uploads/...) against VITE_API_BASE_URL. */
export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("/uploads/") && API_BASE) {
    return `${API_BASE}${url}`;
  }
  return url;
}

function defaultMessageForStatus(status: number): string {
  switch (status) {
    case 400:
      return "The request could not be processed. Please check your inputs.";
    case 401:
      return "Your session has expired. Please sign in again.";
    case 403:
      return "You do not have permission to perform this action.";
    case 404:
      return "The requested resource was not found.";
    case 409:
      return "This action conflicts with the current state. Please refresh and try again.";
    case 422:
      return "Please check the submitted fields and try again.";
    case 429:
      return "Too many requests. Please slow down and try again shortly.";
    case 500:
    case 502:
    case 503:
    case 504:
      return "The server encountered an error. Please try again shortly.";
    default:
      return `Request failed (${status}).`;
  }
}

function normalizeFetchError(err: unknown, timedOut: boolean): ApiError {
  if (err instanceof ApiError) return err;
  if (timedOut) {
    return new ApiError(
      0,
      "TIMEOUT",
      "The server took too long to respond. Please verify the backend is running and retry."
    );
  }
  if (err instanceof DOMException && err.name === "AbortError") {
    return new ApiError(0, "ABORTED", "Request was cancelled.");
  }
  return new ApiError(
    0,
    "NETWORK_ERROR",
    "Unable to reach the Twiggy Genie backend. Check that the server is running and try again."
  );
}

async function parseErrorBody(resp: Response): Promise<ApiError> {
  const body = (await resp.json().catch(() => ({}))) as {
    code?: string;
    message?: string;
    detail?: string;
    details?: Record<string, unknown>;
  };
  let message = body.message || body.detail || defaultMessageForStatus(resp.status);
  // Extract concise field validation details from 422 payloads when available
  if (
    resp.status === 422 &&
    body.code === "VALIDATION_ERROR" &&
    Array.isArray(body.details?.errors) &&
    body.details.errors.length > 0
  ) {
    const first = body.details.errors[0] as { loc?: string[]; msg?: string };
    const field = first.loc?.filter((p) => p !== "body").join(".");
    if (first.msg) {
      message = field ? `${field}: ${first.msg}` : first.msg;
    }
  }
  return new ApiError(resp.status, body.code || `HTTP_${resp.status}`, message, body.details);
}

async function request<T>(
  path: string,
  token: string | null,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  let timedOut = false;
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const resp = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
    if (resp.status === 204) {
      return undefined as T;
    }
    if (!resp.ok) {
      const apiErr = await parseErrorBody(resp);
      if (apiErr.status === 401 && token && onUnauthorizedHandler) {
        onUnauthorizedHandler(apiErr);
      }
      throw apiErr;
    }
    return (await resp.json()) as T;
  } catch (err) {
    throw normalizeFetchError(err, timedOut);
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

function toQuery(
  params: Record<string, string | number | boolean | undefined | null>
): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      sp.set(k, String(v));
    }
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export const api = {
  health: () =>
    request<{ status: string; llm_mode: string; mcp_endpoint: string }>("/health", null, {}, 8_000),

  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    diet: DietType;
    allergens: string[];
    city: string;
    default_budget: number;
  }) =>
    request<{ token: string; user: UserProfile }>("/api/auth/register", null, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (email: string, password: string) =>
    request<{ token: string; user: UserProfile }>("/api/auth/login", null, {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  createEvalToken: (payload: {
    diet: DietType;
    allergens: string[];
    city: string;
    budget: number;
  }) =>
    request<{ token: string; user_id: string; profile: UserProfile }>(
      "/api/eval/token",
      null,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  getProfile: (token: string) => request<UserProfile>("/api/profile", token),

  updateProfile: (
    token: string,
    payload: Partial<{
      full_name: string;
      diet: DietType;
      allergens: string[];
      city: string;
      default_budget: number;
    }>
  ) =>
    request<UserProfile>("/api/profile", token, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  listAddresses: (token: string) =>
    request<Address[]>("/api/profile/addresses", token),

  addAddress: (
    token: string,
    payload: {
      label: string;
      line1: string;
      area?: string;
      city: string;
      pincode?: string;
      lat?: number;
      lng?: number;
      is_default?: boolean;
    }
  ) =>
    request<Address>("/api/profile/addresses", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteAddress: (token: string, id: string) =>
    request<void>(`/api/profile/addresses/${encodeURIComponent(id)}`, token, {
      method: "DELETE",
    }),

  getRestaurants: (
    token: string,
    filters: {
      query?: string;
      city?: string;
      cuisine?: string;
      only_open?: boolean;
      min_rating?: number;
      max_price_band?: number;
      max_budget?: number;
      max_eta_minutes?: number;
      respect_user_constraints?: boolean;
      limit?: number;
    } = {}
  ) => request<RestaurantSummary[]>(`/api/restaurants${toQuery(filters)}`, token),

  getRestaurant: (token: string, restaurantId: string) =>
    request<RestaurantSummary>(
      `/api/restaurants/${encodeURIComponent(restaurantId)}`,
      token
    ),

  getMenu: (
    token: string,
    restaurantId: string,
    filters: {
      query?: string;
      min_price?: number;
      max_price?: number;
      veg_type?: "veg" | "egg" | "nonveg";
      jain_only?: boolean;
      min_spice?: number;
      max_spice?: number;
      exclude_allergens?: string;
      only_compatible?: boolean;
    } = {}
  ) =>
    request<MenuResponse>(
      `/api/restaurants/${encodeURIComponent(restaurantId)}/menu${toQuery(filters)}`,
      token
    ),

  getCart: (token: string) => request<Cart>("/api/cart", token),

  addToCart: (
    token: string,
    dishId: string,
    quantity = 1,
    mode: "add" | "set" = "add",
    replaceDishId?: string
  ) =>
    request<Cart>("/api/cart/items", token, {
      method: "POST",
      body: JSON.stringify({
        dish_id: dishId,
        quantity,
        mode,
        ...(replaceDishId ? { replace_dish_id: replaceDishId } : {}),
      }),
    }),

  updateCartItem: (token: string, dishId: string, quantity: number) =>
    request<Cart>(`/api/cart/items/${encodeURIComponent(dishId)}`, token, {
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    }),

  removeCartItem: (token: string, dishId: string) =>
    request<Cart>(`/api/cart/items/${encodeURIComponent(dishId)}`, token, {
      method: "DELETE",
    }),

  clearCart: (token: string) =>
    request<Cart>("/api/cart", token, { method: "DELETE" }),

  previewOrder: (token: string, budget?: number) =>
    request<OrderPreview>("/api/orders/preview", token, {
      method: "POST",
      body: JSON.stringify(budget ? { budget } : {}),
    }),

  placeOrder: (
    token: string,
    confirmationId: string,
    highValueConfirmed = false,
    budgetOverrideConfirmed = false
  ) =>
    request<Order>("/api/orders", token, {
      method: "POST",
      body: JSON.stringify({
        confirmation_id: confirmationId,
        high_value_confirmed: highValueConfirmed,
        budget_override_confirmed: budgetOverrideConfirmed,
      }),
    }),

  listOrders: (token: string) => request<Order[]>("/api/orders", token),

  getOrder: (token: string, orderId: string) =>
    request<Order>(`/api/orders/${encodeURIComponent(orderId)}`, token),

  cancelOrder: (token: string, orderId: string, reason?: string) =>
    request<Order>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, token, {
      method: "POST",
      body: JSON.stringify({ reason: reason || "Cancelled by user" }),
    }),

  listConversations: (token: string) =>
    request<ConversationSummary[]>("/api/conversations", token),

  createConversation: (token: string) =>
    request<ConversationDetail>("/api/conversations", token, {
      method: "POST",
    }),

  getConversation: (token: string, id: string) =>
    request<ConversationDetail>(`/api/conversations/${encodeURIComponent(id)}`, token),

  deleteConversation: (token: string, id: string) =>
    request<void>(`/api/conversations/${encodeURIComponent(id)}`, token, {
      method: "DELETE",
    }),

  listSupportTickets: (token: string) =>
    request<SupportTicket[]>("/api/support/tickets", token),

  getSupportTicket: (token: string, ticketId: string) =>
    request<SupportTicket>(
      `/api/support/tickets/${encodeURIComponent(ticketId)}`,
      token
    ),

  createSupportTicket: (
    token: string,
    payload: {
      order_id: string;
      issue_category: IssueCategory;
      request_type: SupportRequestType;
      description: string;
      requested_refund_amount?: number | null;
    }
  ) =>
    request<SupportTicket>("/api/support/tickets", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateSupportTicket: (
    token: string,
    ticketId: string,
    payload: { description?: string; requested_refund_amount?: number | null; status?: string }
  ) =>
    request<SupportTicket>(
      `/api/support/tickets/${encodeURIComponent(ticketId)}`,
      token,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    ),
};

export interface OrderStreamCallbacks {
  onOpen?: () => void;
  onError?: (err: ApiError) => void;
}

export async function subscribeOrderStream(
  token: string,
  orderId: string,
  onOrder: (order: Order) => void,
  signal: AbortSignal,
  callbacks: OrderStreamCallbacks = {}
): Promise<void> {
  const connectController = new AbortController();
  let timedOut = false;
  const onAbort = () => connectController.abort();
  signal.addEventListener("abort", onAbort, { once: true });
  const timer = window.setTimeout(() => {
    timedOut = true;
    connectController.abort();
  }, STREAM_CONNECT_TIMEOUT_MS);

  let resp: Response;
  try {
    resp = await fetch(
      `${API_BASE}/api/orders/${encodeURIComponent(orderId)}/stream`,
      {
        headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
        signal: connectController.signal,
      }
    );
  } catch (err) {
    window.clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
    if (signal.aborted && !timedOut) return;
    const apiErr = normalizeFetchError(err, timedOut);
    callbacks.onError?.(apiErr);
    throw apiErr;
  } finally {
    window.clearTimeout(timer);
  }

  if (!resp.ok || !resp.body) {
    signal.removeEventListener("abort", onAbort);
    const apiErr = resp.ok
      ? new ApiError(502, "EMPTY_STREAM", "Order status stream returned an empty body.")
      : await parseErrorBody(resp);
    if (apiErr.status === 401 && onUnauthorizedHandler) {
      onUnauthorizedHandler(apiErr);
    }
    callbacks.onError?.(apiErr);
    throw apiErr;
  }

  callbacks.onOpen?.();
  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() || "";
      for (const block of blocks) {
        if (!block.trim() || block.startsWith(":")) continue;
        const dataLines = block
          .split("\n")
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).trim());
        if (dataLines.length) {
          try {
            onOrder(JSON.parse(dataLines.join("\n")) as Order);
          } catch {
            // Skip malformed keepalive/partial event frame safely
          }
        }
      }
    }
  } catch (err) {
    if (!signal.aborted) {
      const apiErr = normalizeFetchError(err, false);
      callbacks.onError?.(apiErr);
      throw apiErr;
    }
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

export interface StreamHandlers {
  onMeta?: (data: { conversation_id: string; mode: string }) => void;
  onToolStart?: (data: { tool: string; arguments: Record<string, unknown> }) => void;
  onToolResult?: (data: {
    tool: string;
    arguments: Record<string, unknown>;
    ok: boolean;
    duration_ms: number;
    summary: string;
    error_code: string | null;
  }) => void;
  onUiPayload?: (data: Record<string, unknown>) => void;
  onToken?: (text: string) => void;
  onDone?: (data: {
    conversation_id: string;
    message_id: string;
    decision: string;
    intent: string;
    reply: string;
    tool_trace: unknown[];
    state: Record<string, unknown>;
    title: string;
  }) => void;
}

export async function streamChat(
  token: string,
  conversationId: string | null,
  message: string,
  handlers: StreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, STREAM_CONNECT_TIMEOUT_MS);

  let resp: Response;
  try {
    resp = await fetch(`${API_BASE}/api/chat/stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        Accept: "text/event-stream",
      },
      body: JSON.stringify({ conversation_id: conversationId, message }),
      signal: controller.signal,
    });
  } catch (err) {
    window.clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onExternalAbort);
    throw normalizeFetchError(err, timedOut);
  } finally {
    window.clearTimeout(timer);
  }

  if (!resp.ok || !resp.body) {
    if (signal) signal.removeEventListener("abort", onExternalAbort);
    const apiErr = resp.ok
      ? new ApiError(502, "STREAM_ERROR", "Chat stream returned no response body.")
      : await parseErrorBody(resp);
    if (apiErr.status === 401 && onUnauthorizedHandler) {
      onUnauthorizedHandler(apiErr);
    }
    throw apiErr;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() || "";

      for (const block of blocks) {
        if (!block.trim()) continue;
        let eventName = "message";
        const dataLines: string[] = [];
        for (const line of block.split("\n")) {
          if (line.startsWith("event:")) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            dataLines.push(line.slice(5).trim());
          }
        }
        if (!dataLines.length) continue;
        const payload = JSON.parse(dataLines.join("\n"));
        if (eventName === "error") {
          throw new ApiError(
            500,
            payload.code || "STREAM_ERROR",
            payload.message || "The Genie assistant encountered an error."
          );
        }
        if (eventName === "meta") handlers.onMeta?.(payload);
        else if (eventName === "tool_start") handlers.onToolStart?.(payload);
        else if (eventName === "tool_result") handlers.onToolResult?.(payload);
        else if (eventName === "ui_payload") handlers.onUiPayload?.(payload);
        else if (eventName === "token") handlers.onToken?.(payload.text || "");
        else if (eventName === "done") handlers.onDone?.(payload);
      }
    }
  } catch (err) {
    throw normalizeFetchError(err, false);
  } finally {
    if (signal) signal.removeEventListener("abort", onExternalAbort);
  }
}
