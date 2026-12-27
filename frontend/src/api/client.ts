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

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  token: string | null,
  init: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const resp = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (resp.status === 204) {
    return undefined as T;
  }
  const body = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new ApiError(
      resp.status,
      body.code || "HTTP_ERROR",
      body.message || `Request failed (${resp.status})`
    );
  }
  return body as T;
}

function toQuery(params: Record<string, string | number | boolean | undefined | null>): string {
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
    request<void>(`/api/profile/addresses/${id}`, token, { method: "DELETE" }),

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
  ) =>
    request<RestaurantSummary[]>(
      `/api/restaurants${toQuery(filters)}`,
      token
    ),

  getRestaurant: (token: string, restaurantId: string) =>
    request<RestaurantSummary>(`/api/restaurants/${encodeURIComponent(restaurantId)}`, token),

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
    request<Cart>(`/api/cart/items/${dishId}`, token, {
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    }),

  removeCartItem: (token: string, dishId: string) =>
    request<Cart>(`/api/cart/items/${dishId}`, token, { method: "DELETE" }),

  clearCart: (token: string) =>
    request<Cart>("/api/cart", token, { method: "DELETE" }),

  previewOrder: (token: string) =>
    request<OrderPreview>("/api/orders/preview", token, {
      method: "POST",
      body: JSON.stringify({}),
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

  cancelOrder: (token: string, orderId: string, reason?: string) =>
    request<Order>(`/api/orders/${orderId}/cancel`, token, {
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
    request<ConversationDetail>(`/api/conversations/${id}`, token),

  deleteConversation: (token: string, id: string) =>
    request<void>(`/api/conversations/${id}`, token, { method: "DELETE" }),

  listSupportTickets: (token: string) =>
    request<SupportTicket[]>("/api/support/tickets", token),

  getSupportTicket: (token: string, ticketId: string) =>
    request<SupportTicket>(`/api/support/tickets/${ticketId}`, token),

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
    request<SupportTicket>(`/api/support/tickets/${ticketId}`, token, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
};

export async function subscribeOrderStream(
  token: string,
  orderId: string,
  onOrder: (order: Order) => void,
  signal: AbortSignal
): Promise<void> {
  const resp = await fetch(`${API_BASE}/api/orders/${encodeURIComponent(orderId)}/stream`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
    signal,
  });
  if (!resp.ok || !resp.body) return;
  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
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
        onOrder(JSON.parse(dataLines.join("\n")) as Order);
      }
    }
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
  const resp = await fetch(`${API_BASE}/api/chat/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      Accept: "text/event-stream",
    },
    body: JSON.stringify({ conversation_id: conversationId, message }),
    signal,
  });

  if (!resp.ok || !resp.body) {
    const err = await resp.json().catch(() => ({}));
    throw new ApiError(
      resp.status,
      err.code || "STREAM_ERROR",
      err.message || `Chat stream failed (${resp.status})`
    );
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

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
      if (eventName === "meta") handlers.onMeta?.(payload);
      else if (eventName === "tool_start") handlers.onToolStart?.(payload);
      else if (eventName === "tool_result") handlers.onToolResult?.(payload);
      else if (eventName === "ui_payload") handlers.onUiPayload?.(payload);
      else if (eventName === "token") handlers.onToken?.(payload.text || "");
      else if (eventName === "done") handlers.onDone?.(payload);
    }
  }
}
