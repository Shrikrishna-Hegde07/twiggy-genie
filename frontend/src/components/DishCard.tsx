import { AlertTriangle, Clock, Flame, Minus, Plus, ShieldCheck, Sparkles } from "lucide-react";
import { getDishImage } from "../lib/media";
import type { Dish } from "../types";
import { SmartFoodImage } from "./SmartFoodImage";

interface DishCardProps {
  dish: Dish;
  cuisineFallback?: string;
  quantityInCart?: number;
  restaurantClosed?: boolean;
  busy?: boolean;
  onAdd: (dishId: string) => void;
  onUpdateQty?: (dishId: string, qty: number) => void;
  onAskGenie?: (dish: Dish) => void;
}

function DietIndicator({ vegType }: { vegType: Dish["veg_type"] }) {
  const color =
    vegType === "veg" ? "#169E74" : vegType === "egg" ? "#D97706" : "#DC2626";
  const label =
    vegType === "veg" ? "Vegetarian" : vegType === "egg" ? "Contains egg" : "Non-vegetarian";
  return (
    <span
      title={label}
      aria-label={label}
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border-[1.5px]"
      style={{ borderColor: color }}
    >
      <span
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: color }}
      />
    </span>
  );
}

export function DishCard({
  dish,
  cuisineFallback = "",
  quantityInCart = 0,
  restaurantClosed = false,
  busy = false,
  onAdd,
  onUpdateQty,
  onAskGenie,
}: DishCardProps) {
  const blocked = !dish.diet_compatible || !dish.allergen_safe || !dish.is_available;
  const imgSrc = getDishImage(dish.name, cuisineFallback, dish.image_url);

  return (
    <div
      className={`tg-card group flex gap-3.5 rounded-2xl p-3.5 ${
        blocked ? "opacity-75" : ""
      }`}
    >
      {/* Left: Details */}
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <DietIndicator vegType={dish.veg_type} />
            {dish.jain_friendly && (
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                style={{
                  backgroundColor: "var(--mint-soft)",
                  color: "var(--mint-text)",
                }}
              >
                Jain
              </span>
            )}
            <span
              className="text-[10px] font-mono ml-auto"
              style={{ color: "var(--text-muted)" }}
            >
              {dish.id}
            </span>
          </div>

          <h4
            className="mt-1.5 font-display text-sm font-bold leading-snug line-clamp-2"
            style={{ color: "var(--text)" }}
          >
            {dish.name}
          </h4>

          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs tabular-nums">
            <span className="font-bold" style={{ color: "var(--text)" }}>
              ₹{dish.price}
            </span>
            <span
              className="inline-flex items-center gap-0.5 text-[11px]"
              style={{ color: "var(--text-muted)" }}
            >
              <Clock className="h-3 w-3" />
              {dish.prep_minutes}m
            </span>
            {dish.spice_level > 0 && (
              <span
                className="inline-flex items-center gap-0.5 text-[11px] font-medium"
                style={{ color: dish.spice_level >= 4 ? "var(--danger)" : "var(--amber)" }}
                title={`Spice level ${dish.spice_level} of 5`}
              >
                <Flame className="h-3 w-3" />
                {dish.spice_level}/5
              </span>
            )}
          </div>
        </div>

        {/* Allergens & Safety badges */}
        <div className="flex flex-wrap items-center gap-1.5">
          {dish.allergens && dish.allergens.length > 0 ? (
            dish.allergens.map((a) => (
              <span
                key={a}
                className="rounded-md px-1.5 py-0.5 text-[10px] font-medium border"
                style={{
                  backgroundColor: "var(--surface-muted)",
                  borderColor: "var(--border)",
                  color: "var(--text-secondary)",
                }}
              >
                {a}
              </span>
            ))
          ) : dish.allergens_verified ? (
            <span
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
              style={{
                backgroundColor: "var(--mint-soft)",
                color: "var(--mint-text)",
              }}
            >
              <ShieldCheck className="h-3 w-3" />
              No listed allergens
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
              style={{
                backgroundColor: "var(--amber-soft)",
                color: "var(--amber)",
              }}
            >
              <AlertTriangle className="h-3 w-3" />
              Unverified allergens
            </span>
          )}

          {blocked && dish.safety_warnings.length > 0 && (
            <span
              className="text-[10px] font-semibold line-clamp-1"
              style={{ color: "var(--danger)" }}
              title={dish.safety_warnings.join(" ")}
            >
              {dish.safety_warnings[0]}
            </span>
          )}

          {onAskGenie && (
            <button
              type="button"
              onClick={() => onAskGenie(dish)}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold transition hover:opacity-80"
              style={{ color: "var(--primary)", backgroundColor: "var(--primary-soft)" }}
              title="Ask Genie about allergens, cheaper or less spicy alternatives"
            >
              <Sparkles className="h-2.5 w-2.5" />
              Ask Genie
            </button>
          )}
        </div>
      </div>

      {/* Right: Image + Add / Qty control */}
      <div className="flex w-28 shrink-0 flex-col items-center justify-between gap-2">
        <SmartFoodImage
          src={imgSrc}
          alt={dish.name}
          aspectClass="aspect-[4/3]"
          fallbackLabel={dish.name}
          className="w-full rounded-xl"
        />

        {quantityInCart > 0 && onUpdateQty ? (
          <div
            className="flex h-8 w-full items-center justify-between rounded-xl border px-1.5"
            style={{
              backgroundColor: "var(--primary-soft)",
              borderColor: "var(--primary)",
            }}
          >
            <button
              type="button"
              disabled={busy}
              onClick={() => onUpdateQty(dish.id, quantityInCart - 1)}
              aria-label={`Decrease quantity of ${dish.name}`}
              className="flex h-6 w-6 items-center justify-center rounded-lg transition hover:opacity-75"
              style={{ color: "var(--primary)" }}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span
              className="text-xs font-extrabold tabular-nums"
              style={{ color: "var(--primary)" }}
            >
              {quantityInCart}
            </span>
            <button
              type="button"
              disabled={busy || restaurantClosed}
              onClick={() => onUpdateQty(dish.id, quantityInCart + 1)}
              aria-label={`Increase quantity of ${dish.name}`}
              className="flex h-6 w-6 items-center justify-center rounded-lg transition hover:opacity-75 disabled:opacity-40"
              style={{ color: "var(--primary)" }}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy || blocked || restaurantClosed}
            onClick={() => onAdd(dish.id)}
            className="flex h-8 w-full items-center justify-center gap-1 rounded-xl border text-xs font-bold transition disabled:opacity-45 disabled:cursor-not-allowed"
            style={{
              backgroundColor:
                blocked || restaurantClosed ? "var(--surface-muted)" : "var(--surface)",
              borderColor:
                blocked || restaurantClosed ? "var(--border)" : "var(--primary)",
              color:
                blocked || restaurantClosed ? "var(--text-muted)" : "var(--primary)",
            }}
          >
            {restaurantClosed ? (
              "Closed"
            ) : blocked ? (
              "Restricted"
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                Add
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
