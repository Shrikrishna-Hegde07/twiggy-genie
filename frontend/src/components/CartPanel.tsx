import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  Minus,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import type { Cart, OrderPreview } from "../types";

interface CartPanelProps {
  cart: Cart | null;
  preview: OrderPreview | null;
  busy: boolean;
  onUpdateQty: (dishId: string, qty: number) => void;
  onClearCart: () => void;
  onPreviewOrder: () => void;
  onPlaceOrder: (highValueOk: boolean, budgetOk: boolean) => void;
}

export function CartPanel({
  cart,
  preview,
  busy,
  onUpdateQty,
  onClearCart,
  onPreviewOrder,
  onPlaceOrder,
}: CartPanelProps) {
  const [highValueChecked, setHighValueChecked] = useState(false);
  const [budgetChecked, setBudgetChecked] = useState(false);

  const hasItems = Boolean(cart && cart.items.length > 0);
  const activePreview = preview && cart && preview.cart_version === cart.version ? preview : null;
  const needsHV = Boolean(activePreview?.requires_high_value_approval);
  const needsBudget = Boolean(activePreview?.requires_budget_override_approval);
  const canConfirm =
    Boolean(activePreview) &&
    (!needsHV || highValueChecked) &&
    (!needsBudget || budgetChecked);

  return (
    <aside className="flex h-full w-80 shrink-0 flex-col border-l border-stone-200/80 bg-white">
      <div className="flex items-center justify-between border-b border-stone-200/80 px-4 py-4">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4.5 w-4.5 text-[#E3410D]" />
          <h2 className="font-display text-sm font-bold text-stone-900">
            Live Cart
          </h2>
          {cart && cart.item_count > 0 && (
            <span className="rounded-full bg-[#F9571E] px-2 py-0.5 text-[11px] font-bold text-white">
              {cart.item_count}
            </span>
          )}
        </div>
        {hasItems && (
          <button
            onClick={onClearCart}
            disabled={busy}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-stone-500 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {!hasItems ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-stone-200 bg-stone-50/70 px-4 py-12 text-center">
            <ShoppingBag className="h-8 w-8 text-stone-300 mb-2" />
            <p className="text-sm font-semibold text-stone-700">Your cart is empty</p>
            <p className="mt-1 text-xs text-stone-400">
              Ask Genie to find dishes matching your diet, allergens, and budget.
            </p>
          </div>
        ) : (
          <>
            {/* Restaurant info */}
            <div className="rounded-xl border border-stone-200/80 bg-[#FFFBF7] p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-stone-900">
                    {cart?.restaurant_name}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    {cart?.restaurant_id} · {cart?.city}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    cart?.restaurant_is_open
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-rose-100 text-rose-700"
                  }`}
                >
                  {cart?.restaurant_is_open ? "Open" : "Closed"}
                </span>
              </div>

              {cart?.eta && (
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-600">
                  <span className="flex items-center gap-1 font-medium">
                    <Clock className="h-3.5 w-3.5 text-[#E3410D]" />
                    {cart.eta.total_eta_minutes} min
                  </span>
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-stone-400" />
                    {cart.eta.distance_km} km
                  </span>
                  <span className="text-[10px] text-stone-400">
                    prep {cart.eta.prep_minutes}m + ride {cart.eta.travel_minutes}m
                  </span>
                </div>
              )}
              {cart?.eta?.coordinate_source === "city_centroid_fallback" && (
                <p className="mt-1.5 text-[10px] text-amber-700">
                  ETA uses {cart.city} city-center fallback (address unverified).
                </p>
              )}
            </div>

            {/* Cart Items */}
            <div className="divide-y divide-stone-100 rounded-xl border border-stone-200/80">
              {cart?.items.map((item) => (
                <div key={item.dish_id} className="p-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-block h-2 w-2 rounded-full shrink-0 ${
                          item.veg_type === "veg"
                            ? "bg-emerald-600"
                            : item.veg_type === "egg"
                            ? "bg-amber-500"
                            : "bg-rose-600"
                        }`}
                      />
                      <p className="truncate text-xs font-semibold text-stone-900">
                        {item.name}
                      </p>
                    </div>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      ₹{item.unit_price} each
                      {item.jain_friendly ? " · Jain" : ""}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="flex items-center rounded-lg border border-stone-200 bg-stone-50">
                      <button
                        disabled={busy}
                        onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                        className="p-1 text-stone-600 hover:text-stone-900 disabled:opacity-40"
                        aria-label={`Decrease ${item.name}`}
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="px-2 text-xs font-bold text-stone-900">
                        {item.quantity}
                      </span>
                      <button
                        disabled={busy}
                        onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                        className="p-1 text-stone-600 hover:text-stone-900 disabled:opacity-40"
                        aria-label={`Increase ${item.name}`}
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="text-xs font-bold text-stone-900">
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
                    className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Price breakdown */}
            <div className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span>
                <span>₹{cart?.subtotal}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Delivery fee</span>
                <span>₹{cart?.delivery_fee}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Platform fee (GST incl.)</span>
                <span>₹{cart?.platform_fee}</span>
              </div>
              <div className="border-t border-stone-200 pt-1.5 flex justify-between text-sm font-extrabold text-stone-900">
                <span>Total</span>
                <span>₹{cart?.total}</span>
              </div>
            </div>

            {/* Active Confirmation Card */}
            {activePreview && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-bold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4" />
                    Preview Ready
                  </span>
                  <span className="text-[10px] font-mono text-emerald-700">
                    v{activePreview.cart_version}
                  </span>
                </div>
                <p className="text-[10px] font-mono text-emerald-900/80 break-all">
                  ID: {activePreview.confirmation_id}
                </p>
                <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                  <span className="rounded bg-white px-2 py-0.5 text-emerald-700 border border-emerald-200">
                    Diet: {activePreview.diet_validation_status}
                  </span>
                  <span className="rounded bg-white px-2 py-0.5 text-emerald-700 border border-emerald-200">
                    Allergens: {activePreview.allergen_validation_status}
                  </span>
                </div>

                {needsHV && (
                  <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={highValueChecked}
                      onChange={(e) => setHighValueChecked(e.target.checked)}
                      className="mt-0.5 accent-[#E3410D]"
                    />
                    <span>
                      <ShieldAlert className="inline h-3.5 w-3.5 mr-1 text-amber-700" />
                      I explicitly approve placing this order over ₹2,000 (total ₹{activePreview.total}).
                    </span>
                  </label>
                )}

                {needsBudget && (
                  <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={budgetChecked}
                      onChange={(e) => setBudgetChecked(e.target.checked)}
                      className="mt-0.5 accent-[#E3410D]"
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
        <div className="border-t border-stone-200/80 p-4 bg-[#FFFBF7]">
          {activePreview ? (
            <button
              disabled={busy || !canConfirm}
              onClick={() => {
                onPlaceOrder(highValueChecked, budgetChecked);
                setHighValueChecked(false);
                setBudgetChecked(false);
              }}
              className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Confirm & Place Order · ₹{activePreview.total}
            </button>
          ) : (
            <button
              disabled={busy || cart?.restaurant_is_open === false}
              onClick={onPreviewOrder}
              className="w-full rounded-xl bg-[#F9571E] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#E3410D] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Preview Order & Validate · ₹{cart?.total}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
