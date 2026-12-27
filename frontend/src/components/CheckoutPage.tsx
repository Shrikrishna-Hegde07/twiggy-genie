import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { Cart, OrderPreview } from "../types";

interface CheckoutPageProps {
  cart: Cart | null;
  preview: OrderPreview | null;
  busy: boolean;
  onBackToCart: () => void;
  onGeneratePreview: () => void;
  onConfirmOrder: (highValueOk: boolean, budgetOk: boolean) => void;
}

export function CheckoutPage({
  cart,
  preview,
  busy,
  onBackToCart,
  onGeneratePreview,
  onConfirmOrder,
}: CheckoutPageProps) {
  const [hvOk, setHvOk] = useState(false);
  const [budgetOk, setBudgetOk] = useState(false);

  const activePreview =
    preview && cart && preview.cart_version === cart.version ? preview : null;

  useEffect(() => {
    setHvOk(false);
    setBudgetOk(false);
  }, [activePreview?.confirmation_id]);

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center space-y-3">
        <h1 className="font-display text-2xl font-extrabold">Your cart is empty</h1>
        <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
          Add at least one safe dish before checking out.
        </p>
        <button type="button" onClick={onBackToCart} className="tg-btn-primary rounded-full px-5 py-2.5 text-xs font-bold">
          Back to Cart
        </button>
      </div>
    );
  }

  const needsHV = Boolean(activePreview?.requires_high_value_approval);
  const needsBudget = Boolean(activePreview?.requires_budget_override_approval);
  const readyToPlace =
    Boolean(activePreview) && (!needsHV || hvOk) && (!needsBudget || budgetOk);

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 space-y-5">
      <button
        type="button"
        onClick={onBackToCart}
        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold"
        style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)", color: "var(--text)" }}
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Cart
      </button>

      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
          Review &amp; Confirm Order
        </h1>
        <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
          Final backend safety check with single-use SHA-256 confirmation ID protection.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          {/* Restaurant & ETA */}
          <div className="tg-card rounded-3xl p-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-extrabold">{cart.restaurant_name}</h2>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  {cart.restaurant_id} · {cart.city}
                </p>
              </div>
              <span
                className="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase"
                style={{
                  backgroundColor: cart.restaurant_is_open ? "var(--mint-soft)" : "var(--danger-soft)",
                  color: cart.restaurant_is_open ? "var(--mint-text)" : "var(--danger)",
                }}
              >
                {cart.restaurant_is_open ? "Open" : "Closed"}
              </span>
            </div>
            {cart.eta && (
              <div className="flex flex-wrap gap-4 text-xs tabular-nums pt-1" style={{ color: "var(--text-secondary)" }}>
                <span className="inline-flex items-center gap-1 font-semibold">
                  <Clock className="h-3.5 w-3.5" style={{ color: "var(--primary)" }} />
                  {cart.eta.total_eta_minutes} min (prep {cart.eta.prep_minutes}m + travel {cart.eta.travel_minutes}m)
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  {cart.eta.distance_km} km
                </span>
              </div>
            )}
            {activePreview?.delivery_address && (
              <p className="text-[11px] pt-1" style={{ color: "var(--text-muted)" }}>
                Delivery destination: {String(activePreview.delivery_address.line1 || "")}{" "}
                (verified: {String(activePreview.delivery_address.address_verified ?? false)})
              </p>
            )}
          </div>

          {/* Items */}
          <div className="tg-card rounded-3xl p-5 space-y-3">
            <h3 className="font-display text-sm font-extrabold">Order Items ({cart.item_count})</h3>
            <div className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
              {cart.items.map((item) => (
                <div key={item.dish_id} className="flex items-center justify-between py-2.5 text-xs tabular-nums">
                  <div>
                    <p className="font-bold" style={{ color: "var(--text)" }}>
                      {item.quantity}x {item.name}
                    </p>
                    <p style={{ color: "var(--text-muted)" }}>
                      ₹{item.unit_price} each · {item.veg_type}
                      {item.jain_friendly ? " · Jain" : ""}
                    </p>
                  </div>
                  <span className="font-extrabold">₹{item.line_total}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Summary & Confirmation */}
        <div className="lg:col-span-5 space-y-4">
          <div className="tg-card rounded-3xl p-5 space-y-4">
            <h3 className="font-display text-sm font-extrabold">Bill Breakdown</h3>
            <div className="space-y-2 text-xs tabular-nums">
              <div className="flex justify-between" style={{ color: "var(--text-secondary)" }}>
                <span>Item subtotal</span><span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between" style={{ color: "var(--text-secondary)" }}>
                <span>Delivery charge</span><span>₹{cart.delivery_fee}</span>
              </div>
              <div className="flex justify-between" style={{ color: "var(--text-secondary)" }}>
                <span>Platform fee (GST incl.)</span><span>₹{cart.platform_fee}</span>
              </div>
              <div
                className="flex justify-between border-t pt-2.5 text-base font-extrabold"
                style={{ borderColor: "var(--border)" }}
              >
                <span>Total to Pay</span><span>₹{cart.total}</span>
              </div>
            </div>

            {activePreview ? (
              <div className="space-y-3">
                <div
                  className="rounded-2xl border p-3.5 text-xs space-y-2"
                  style={{ backgroundColor: "var(--mint-soft)", borderColor: "var(--mint)" }}
                >
                  <div className="flex items-center justify-between font-extrabold" style={{ color: "var(--mint-text)" }}>
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" />
                      Safety Checks Passed
                    </span>
                    <span className="font-mono text-[10px]">v{activePreview.cart_version}</span>
                  </div>
                  <p className="text-[11px]" style={{ color: "var(--mint-text)" }}>
                    Diet: <strong>{activePreview.diet_validation_status}</strong> · Allergens:{" "}
                    <strong>{activePreview.allergen_validation_status}</strong>
                  </p>
                  <p className="font-mono text-[10px] break-all opacity-90" style={{ color: "var(--mint-text)" }}>
                    Confirmation ID: {activePreview.confirmation_id}
                  </p>
                </div>

                {needsHV && (
                  <label
                    className="flex items-start gap-2 rounded-xl border p-3 text-xs font-medium cursor-pointer"
                    style={{ backgroundColor: "var(--amber-soft)", borderColor: "var(--amber)" }}
                  >
                    <input
                      type="checkbox"
                      checked={hvOk}
                      onChange={(e) => setHvOk(e.target.checked)}
                      className="mt-0.5 accent-[#E84A27]"
                    />
                    <span>
                      <ShieldAlert className="inline h-3.5 w-3.5 mr-1" style={{ color: "var(--amber)" }} />
                      I explicitly approve placing this order above ₹2,000 (₹{activePreview.total}).
                    </span>
                  </label>
                )}

                {needsBudget && (
                  <label
                    className="flex items-start gap-2 rounded-xl border p-3 text-xs font-medium cursor-pointer"
                    style={{ backgroundColor: "var(--amber-soft)", borderColor: "var(--amber)" }}
                  >
                    <input
                      type="checkbox"
                      checked={budgetOk}
                      onChange={(e) => setBudgetOk(e.target.checked)}
                      className="mt-0.5 accent-[#E84A27]"
                    />
                    <span>
                      I explicitly approve exceeding my budget of ₹{activePreview.budget_limit}.
                    </span>
                  </label>
                )}

                <button
                  type="button"
                  disabled={busy || !readyToPlace}
                  onClick={() => onConfirmOrder(hvOk, budgetOk)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-extrabold text-white transition disabled:opacity-45 disabled:cursor-not-allowed"
                  style={{ backgroundColor: "var(--mint)" }}
                >
                  <Lock className="h-4 w-4" />
                  Confirm &amp; Place Order · ₹{activePreview.total}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy || cart.restaurant_is_open === false}
                onClick={onGeneratePreview}
                className="tg-btn-primary inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-extrabold"
              >
                <ShieldCheck className="h-4 w-4" />
                Validate Cart &amp; Generate Confirmation ID
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
