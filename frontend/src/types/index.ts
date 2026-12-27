export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";
export type ThemeMode = "light" | "dark" | "system";
export type AppView =
  | "welcome"
  | "home"
  | "explore"
  | "search"
  | "genie"
  | "restaurant"
  | "cart"
  | "checkout"
  | "confirmation"
  | "orders"
  | "support"
  | "profile"
  | "preferences"
  | "settings";

export type EntryMode = "genie" | "explore";

export interface Address {
  id: string;
  label: string;
  line1: string;
  area?: string | null;
  city: string;
  pincode?: string | null;
  lat?: number | null;
  lng?: number | null;
  is_default: boolean;
  is_verified: boolean;
  created_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  diet: DietType;
  allergens: string[];
  city: string;
  default_budget: number | null;
  is_eval_user: boolean;
  addresses: Address[];
  created_at: string;
}

export interface ETABreakdown {
  distance_km: number;
  prep_minutes: number;
  travel_minutes: number;
  overhead_minutes: number;
  total_eta_minutes: number;
  coordinate_source: "user_address" | "city_centroid_fallback";
  address_verified: boolean;
  speed_kmh_assumption: number;
}

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  sanitized_description: string;
  data_trust?: string;
  injection_detected: boolean;
  injection_warnings: string[];
  lat?: number;
  lng?: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  min_dish_price?: number | null;
  avg_prep_minutes?: number | null;
  compatible_dish_count?: number | null;
  eta?: ETABreakdown | null;
  image_url?: string | null;
  cover_image_url?: string | null;
  image_source?: string | null;
  image_attribution?: string | null;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[] | null;
  allergens_verified: boolean;
  price: number;
  prep_minutes: number;
  rating: number;
  is_available: boolean;
  diet_compatible: boolean;
  allergen_safe: boolean;
  safety_status: "SAFE" | "BLOCKED" | "UNVERIFIED";
  safety_warnings: string[];
  image_url?: string | null;
  image_source?: string | null;
  image_attribution?: string | null;
}

export interface MenuResponse {
  restaurant: RestaurantSummary;
  dishes: Dish[];
  total_matching_dishes: number;
  profile_constraints_applied: Record<string, unknown>;
}

export interface CartItem {
  dish_id: string;
  name: string;
  restaurant_id: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[] | null;
  allergens_verified: boolean;
  quantity: number;
  unit_price: number;
  line_total: number;
  prep_minutes: number;
}

export interface Cart {
  cart_id: string;
  version: number;
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean | null;
  city: string | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  platform_fee: number;
  total: number;
  budget_limit: number | null;
  exceeds_budget: boolean;
  exceeds_high_value_threshold: boolean;
  high_value_threshold: number;
  eta: ETABreakdown | null;
  warnings: string[];
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  ttl_seconds: number;
  cart_version: number;
  cart_fingerprint: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_is_open: boolean;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  platform_fee: number;
  total: number;
  budget_limit: number | null;
  exceeds_budget: boolean;
  requires_budget_override_approval: boolean;
  exceeds_high_value_threshold: boolean;
  requires_high_value_approval: boolean;
  high_value_threshold: number;
  eta: ETABreakdown;
  delivery_address: Record<string, unknown>;
  diet_validation_status: string;
  allergen_validation_status: string;
  warnings: string[];
}

export interface OrderEvent {
  from_status: string | null;
  to_status: string;
  actor: string;
  note: string | null;
  created_at: string;
}

export interface OrderItem {
  dish_id: string;
  dish_name: string;
  veg_type: string;
  jain_friendly: boolean;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface Order {
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  confirmation_id: string;
  status: string;
  cancellable: boolean;
  subtotal: number;
  delivery_fee: number;
  platform_fee: number;
  total: number;
  distance_km: number;
  prep_minutes: number;
  travel_minutes: number;
  eta_minutes: number;
  delivery_address: Record<string, unknown>;
  high_value_approved: boolean;
  budget_override_approved: boolean;
  cancellation_reason: string | null;
  cancelled_at: string | null;
  status_updated_at: string;
  created_at: string;
  items: OrderItem[];
  events: OrderEvent[];
}

export interface ToolTraceEntry {
  tool: string;
  arguments: Record<string, unknown>;
  ok?: boolean;
  running?: boolean;
  duration_ms?: number;
  summary?: string;
  error_code?: string | null;
}

export interface UIPayload {
  restaurants?: RestaurantSummary[];
  dishes?: Dish[];
  cart?: Cart;
  cart_updated?: boolean;
  preview?: OrderPreview;
  order?: Order;
  orders?: Order[];
  support_draft?: SupportDraft;
}

export type IssueCategory =
  | "MISSING_ITEMS"
  | "INCORRECT_ITEMS"
  | "DAMAGED_PACKAGING"
  | "POOR_QUALITY"
  | "WRONG_RESTAURANT"
  | "DELAYED_DELIVERY"
  | "NOT_DELIVERED"
  | "OTHER";

export type SupportRequestType =
  | "REFUND_INVESTIGATION"
  | "MISSING_ITEM_ASSISTANCE"
  | "REPLACEMENT_REQUEST"
  | "DAMAGED_ITEM_ASSISTANCE"
  | "CANCELLATION_ASSISTANCE";

export type SupportTicketStatus =
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "RESOLVED";

export interface SupportDraft {
  order_id: string;
  issue_category: IssueCategory;
  request_type: SupportRequestType;
  description: string;
}

export interface SupportTicketEvent {
  from_status: string | null;
  to_status: string;
  actor: string;
  note: string | null;
  created_at: string;
}

export interface SupportTicket {
  ticket_id: string;
  user_id: string;
  order_id: string;
  restaurant_name: string;
  order_total: number;
  order_status: string;
  issue_category: IssueCategory;
  request_type: SupportRequestType;
  description: string;
  requested_refund_amount: number | null;
  status: SupportTicketStatus;
  resolution_notes: string | null;
  payment_refund_verified: boolean;
  simulated_resolution: boolean;
  refund_disclosure: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  events: SupportTicketEvent[];
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  tool_trace: ToolTraceEntry[];
  ui_payload: UIPayload;
  created_at: string;
  streaming?: boolean;
}

export interface ConversationSummary {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface ConversationDetail {
  id: string;
  title: string;
  state: Record<string, unknown>;
  messages: ChatMessage[];
  created_at: string;
  updated_at: string;
}
