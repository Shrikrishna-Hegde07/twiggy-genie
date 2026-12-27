import { Clock, ShieldAlert, Star } from "lucide-react";
import { formatPriceBand, getRestaurantImage } from "../lib/media";
import type { RestaurantSummary } from "../types";
import { SmartFoodImage } from "./SmartFoodImage";

interface RestaurantCardProps {
  restaurant: RestaurantSummary;
  onOpen: (restaurantId: string) => void;
  compact?: boolean;
}

export function RestaurantCard({
  restaurant,
  onOpen,
  compact = false,
}: RestaurantCardProps) {
  const imgSrc = getRestaurantImage(restaurant.cuisine, restaurant.image_url);

  return (
    <button
      type="button"
      onClick={() => onOpen(restaurant.id)}
      className="tg-card tg-card-interactive group flex w-full flex-col overflow-hidden rounded-2xl text-left focus:outline-none focus-visible:ring-2 active:scale-[0.99]"
      style={{ ["--tw-ring-color" as string]: "var(--primary)" }}
    >
      <div className="relative w-full">
        <SmartFoodImage
          src={imgSrc}
          alt={`${restaurant.name} — ${restaurant.cuisine}`}
          aspectClass={compact ? "aspect-[16/10]" : "aspect-[4/3]"}
          fallbackLabel={restaurant.name}
          className="w-full"
        />
        {/* Open / Closed overlay pill */}
        <span
          className="absolute top-2.5 left-2.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide backdrop-blur-sm"
          style={{
            backgroundColor: restaurant.is_open
              ? "rgba(22, 158, 116, 0.92)"
              : "rgba(26, 23, 21, 0.85)",
            color: "#FFFFFF",
          }}
        >
          {restaurant.is_open ? "Open" : "Closed"}
        </span>

        {/* Rating pill */}
        <span
          className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-bold tabular-nums shadow-sm"
          style={{ backgroundColor: "rgba(26,23,21,0.88)", color: "#FFFFFF" }}
        >
          <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
          {restaurant.rating.toFixed(1)}
        </span>

        {!restaurant.is_open && (
          <div className="absolute inset-0 bg-black/35" aria-hidden="true" />
        )}
      </div>

      <div className="flex flex-1 flex-col p-3.5">
        <div className="flex items-start justify-between gap-2">
          <h3
            className="font-display text-sm font-bold leading-snug line-clamp-1"
            style={{ color: "var(--text)" }}
          >
            {restaurant.name}
          </h3>
          <span
            className="shrink-0 text-[11px] font-mono"
            style={{ color: "var(--text-muted)" }}
          >
            {restaurant.id}
          </span>
        </div>

        <p
          className="mt-0.5 text-xs line-clamp-1"
          style={{ color: "var(--text-secondary)" }}
        >
          {restaurant.cuisine} · {formatPriceBand(restaurant.price_band)}
          {restaurant.min_dish_price ? ` · from ₹${restaurant.min_dish_price}` : ""}
        </p>

        <div
          className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium tabular-nums"
          style={{ color: "var(--text-secondary)" }}
        >
          {restaurant.eta && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" style={{ color: "var(--primary)" }} />
              {restaurant.eta.total_eta_minutes} min
            </span>
          )}
          <span style={{ color: "var(--text-muted)" }}>{restaurant.city}</span>
          {restaurant.compatible_dish_count !== null &&
            restaurant.compatible_dish_count !== undefined && (
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                style={{
                  backgroundColor:
                    restaurant.compatible_dish_count > 0
                      ? "var(--mint-soft)"
                      : "var(--danger-soft)",
                  color:
                    restaurant.compatible_dish_count > 0
                      ? "var(--mint-text)"
                      : "var(--danger)",
                }}
              >
                {restaurant.compatible_dish_count} safe dish
                {restaurant.compatible_dish_count === 1 ? "" : "es"}
              </span>
            )}
        </div>

        {restaurant.injection_detected && (
          <p
            className="mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold"
            style={{
              backgroundColor: "var(--amber-soft)",
              color: "var(--amber)",
            }}
          >
            <ShieldAlert className="h-3 w-3 shrink-0" />
            Untrusted menu text guarded
          </p>
        )}
      </div>
    </button>
  );
}
