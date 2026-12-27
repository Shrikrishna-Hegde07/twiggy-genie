import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  Minus,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { Cart, OrderPreview } from "../types";

interface CartContentProps {
  cart: Cart | null;
  preview: OrderPreview | null;
  busy: boolean;
  onUpdateQty: (dishId: string, qty: number) => void;
  onClearCart: () => void;
  onPreviewOrder: () => void;
  onPlaceOrder: (highValueOk: boolean, budgetOk: boolean) => void;
  onClose?: () => void;
  onOpenRestaurant?: (restaurantId: string) => void;
  onGoToCheckout?: () => void;
  onAskGenieReviewCart?: () => void;
}

export function CartContent({
  cart,
  preview,
  busy,
  onUpdateQty,
  onClearCart,
  onPreviewOrder,
  onPlaceOrder,
  onClose,
  onOpenRestaurant,
  onGoToCheckout,
  onAskGenieReviewCart,
}: CartContentProps) {
  const [highValueChecked, setHighValueChecked] = useState(false);
  const [budgetChecked, setBudgetChecked] = useState(false);

  const hasItems = Boolean(cart && cart.items.length > 0);
  const activePreview =
    preview && cart && preview.cart_version === cart.version ? preview : null;

  useEffect(() => {
    setHighValueChecked(false);
    setBudgetChecked(false);
  }, [activePreview?.confirmation_id]);
  const needsHV = Boolean(activePreview?.requires_high_value_approval);
  const needsBudget = Boolean(activePreview?.requires_budget_override_approval);
  const canConfirm =
    Boolean(activePreview) &&
    (!needsHV || highValueChecked) &&
    (!needsBudget || budgetChecked);

  return (
    <div
      className="flex h-full flex-col"
      style={{ backgroundColor: "var(--surface)", color: "var(--text)" }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between border-b px-4 py-3.5"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4.5 w-4.5" style={{ color: "var(--primary)" }} />
          <h2 className="font-display text-sm font-extrabold">Your Cart</h2>
          {cart && cart.item_count > 0 && (
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white tabular-nums"
              style={{ backgroundColor: "var(--primary)" }}
            >
              {cart.item_count}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {hasItems && (
            <button
              type="button"
              onClick={onClearCart}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition hover:opacity-80 disabled:opacity-40"
              style={{ color: "var(--danger)" }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close cart"
              className="rounded-lg p-1.5 transition hover:opacity-80"
              style={{ color: "var(--text-muted)" }}
            >
              <X className="h-4.5 w-4.5" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
        {!hasItems ? (
          <div
            className="flex flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-12 text-center"
            style={{
              backgroundColor: "var(--surface-muted)",
              borderColor: "var(--border)",
            }}
          >
            <ShoppingBag className="h-8 w-8 mb-2 opacity-35" style={{ color: "var(--primary)" }} />
            <p className="text-sm font-bold" style={{ color: "var(--text)" }}>
              Cart is empty
            </p>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
              Ask Genie what you crave or browse any restaurant menu to add safe dishes.
            </p>
          </div>
        ) : (
          <>
            {/* Restaurant Summary */}
            <div
              className="rounded-2xl border p-3"
              style={{
                backgroundColor: "var(--surface-cream)",
                borderColor: "var(--border)",
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    cart?.restaurant_id && onOpenRestaurant?.(cart.restaurant_id)
                  }
                  className="text-left min-w-0 hover:underline"
                >
                  <p className="truncate text-xs font-extrabold" style={{ color: "var(--text)" }}>
                    {cart?.restaurant_name}
                  </p>
                  <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                    {cart?.restaurant_id} · {cart?.city}
                  </p>
                </button>
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                  style={{
                    backgroundColor: cart?.restaurant_is_open
                      ? "var(--mint-soft)"
                      : "var(--danger-soft)",
                    color: cart?.restaurant_is_open
                      ? "var(--mint-text)"
                      : "var(--danger)",
                  }}
                >
                  {cart?.restaurant_is_open ? "Open" : "Closed"}
                </span>
              </div>

              {cart?.eta && (
                <div
                  className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold tabular-nums"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" style={{ color: "var(--primary)" }} />
                    {cart.eta.total_eta_minutes} min
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {cart.eta.distance_km} km
                  </span>
                  <span className="text-[10px] font-normal" style={{ color: "var(--text-muted)" }}>
                    prep {cart.eta.prep_minutes}m + travel {cart.eta.travel_minutes}m
                  </span>
                </div>
              )}
              {cart?.eta?.coordinate_source === "city_centroid_fallback" && (
                <p className="mt-1.5 text-[10px]" style={{ color: "var(--amber)" }}>
                  ETA uses {cart.city} city-center fallback (address unverified).
                </p>
              )}
            </div>

            {/* Line Items */}
            <div
              className="divide-y rounded-2xl border overflow-hidden"
              style={{ borderColor: "var(--border)" }}
            >
              {cart?.items.map((item) => (
                <div
                  key={item.dish_id}
                  className="flex items-start justify-between gap-2.5 p-3"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            item.veg_type === "veg"
                              ? "#169E74"
                              : item.veg_type === "egg"
                              ? "#D97706"
                              : "#DC2626",
                        }}
                      />
                      <p className="truncate text-xs font-bold" style={{ color: "var(--text)" }}>
                        {item.name}
                      </p>
                    </div>
                    <p className="mt-0.5 text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                      ₹{item.unit_price} each{item.jain_friendly ? " · Jain" : ""}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div
                      className="flex items-center rounded-lg border"
                      style={{
                        backgroundColor: "var(--surface-muted)",
                        borderColor: "var(--border)",
                      }}
                    >
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                        aria-label={`Decrease ${item.name}`}
                        className="p-1.5 hover:opacity-75 disabled:opacity-40"
                        style={{ color: "var(--text)" }}
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="px-2 text-xs font-extrabold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                        aria-label={`Increase ${item.name}`}
                        className="p-1.5 hover:opacity-75 disabled:opacity-40"
                        style={{ color: "var(--text)" }}
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="text-xs font-bold tabular-nums">
                      ₹{item.line_total}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Warnings */}
            {cart && cart.warnings.length > 0 && (
              <div className="space-y-1.5">
                {cart.warnings.map((w, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px]"
                    style={{
                      backgroundColor: "var(--amber-soft)",
                      borderColor: "var(--amber)",
                      color: "var(--amber)",
                    }}
                  >
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Price Breakdown */}
            <div
              className="rounded-2xl border p-3 space-y-1.5 text-xs tabular-nums"
              style={{
                backgroundColor: "var(--surface-muted)",
                borderColor: "var(--border)",
              }}
            >
              <div className="flex justify-between" style={{ color: "var(--text-secondary)" }}>
                <span>Item subtotal</span>
                <span>₹{cart?.subtotal}</span>
              </div>
              <div className="flex justify-between" style={{ color: "var(--text-secondary)" }}>
                <span>Delivery charge</span>
                <span>₹{cart?.delivery_fee}</span>
              </div>
              <div className="flex justify-between" style={{ color: "var(--text-secondary)" }}>
                <span>Platform fee (GST incl.)</span>
                <span>₹{cart?.platform_fee}</span>
              </div>
              <div
                className="flex justify-between border-t pt-2 text-sm font-extrabold"
                style={{ borderColor: "var(--border)", color: "var(--text)" }}
              >
                <span>To Pay</span>
                <span>₹{cart?.total}</span>
              </div>
            </div>

            {/* Confirmation ID Card */}
            {activePreview && (
              <div
                className="rounded-2xl border p-3 space-y-2.5 text-xs"
                style={{
                  backgroundColor: "var(--mint-soft)",
                  borderColor: "var(--mint)",
                }}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="inline-flex items-center gap-1.5 font-extrabold"
                    style={{ color: "var(--mint-text)" }}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Order Preview Verified
                  </span>
                  <span className="font-mono text-[10px]" style={{ color: "var(--mint-text)" }}>
                    v{activePreview.cart_version}
                  </span>
                </div>
                <p
                  className="font-mono text-[10px] break-all opacity-90"
                  style={{ color: "var(--mint-text)" }}
                >
                  {activePreview.confirmation_id}
                </p>
                <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                  <span
                    className="rounded-md px-2 py-0.5 border"
                    style={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--mint)",
                      color: "var(--mint-text)",
                    }}
                  >
                    Diet: {activePreview.diet_validation_status}
                  </span>
                  <span
                    className="rounded-md px-2 py-0.5 border"
                    style={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--mint)",
                      color: "var(--mint-text)",
                    }}
                  >
                    Allergens: {activePreview.allergen_validation_status}
                  </span>
                </div>

                {needsHV && (
                  <label
                    className="flex items-start gap-2 rounded-xl border p-2.5 text-[11px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: "var(--amber-soft)",
                      borderColor: "var(--amber)",
                      color: "var(--text)",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={highValueChecked}
                      onChange={(e) => setHighValueChecked(e.target.checked)}
                      className="mt-0.5 accent-[#E84A27]"
                    />
                    <span>
                      <ShieldAlert className="inline h-3.5 w-3.5 mr-1" style={{ color: "var(--amber)" }} />
                      I explicitly approve this order exceeding ₹2,000 (₹{activePreview.total}).
                    </span>
                  </label>
                )}

                {needsBudget && (
                  <label
                    className="flex items-start gap-2 rounded-xl border p-2.5 text-[11px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: "var(--amber-soft)",
                      borderColor: "var(--amber)",
                      color: "var(--text)",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={budgetChecked}
                      onChange={(e) => setBudgetChecked(e.target.checked)}
                      className="mt-0.5 accent-[#E84A27]"
                    />
                    <span>
                      I explicitly approve exceeding my ₹{activePreview.budget_limit} budget.
                    </span>
                  </label>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer CTA */}
      {hasItems && (
        <div
          className="border-t p-4 safe-bottom space-y-2"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
        >
          {onAskGenieReviewCart && (
            <button
              type="button"
              onClick={onAskGenieReviewCart}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition hover:opacity-85"
              style={{
                backgroundColor: "var(--primary-soft)",
                borderColor: "var(--primary)",
                color: "var(--primary)",
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ask Genie to check / swap items
            </button>
          )}
          {onGoToCheckout ? (
            <button
              type="button"
              disabled={busy || cart?.restaurant_is_open === false}
              onClick={onGoToCheckout}
              className="tg-btn-primary w-full rounded-xl py-3 text-sm font-extrabold"
            >
              Proceed to Checkout · ₹{cart?.total}
            </button>
          ) : activePreview ? (
            <button
              type="button"
              disabled={busy || !canConfirm}
              onClick={() => {
                onPlaceOrder(highValueChecked, budgetChecked);
                setHighValueChecked(false);
                setBudgetChecked(false);
              }}
              className="w-full rounded-xl py-3 text-sm font-extrabold text-white transition disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.99]"
              style={{ backgroundColor: "var(--mint)" }}
            >
              Confirm &amp; Place Order · ₹{activePreview.total}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || cart?.restaurant_is_open === false}
              onClick={onPreviewOrder}
              className="tg-btn-primary w-full rounded-xl py-3 text-sm font-extrabold"
            >
              Preview &amp; Validate Order · ₹{cart?.total}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface CartDrawerProps extends CartContentProps {
  open: boolean;
  onClose: () => void;
}

export function CartDrawer({ open, onClose, ...rest }: CartDrawerProps) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative h-full w-full max-w-sm shadow-2xl">
        <CartContent {...rest} onClose={onClose} />
      </div>
    </div>
  );
}
