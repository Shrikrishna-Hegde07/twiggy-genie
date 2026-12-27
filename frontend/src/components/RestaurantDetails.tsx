import { ArrowLeft, Clock, MapPin, ShieldAlert, Sparkles, Star } from "lucide-react";
import { formatPriceBand, getRestaurantImage } from "../lib/media";
import type { Cart, Dish, MenuResponse } from "../types";
import { MenuSection } from "./MenuSection";
import { SmartFoodImage } from "./SmartFoodImage";

interface RestaurantDetailsProps {
  menu: MenuResponse | null;
  loading: boolean;
  error: string | null;
  cart: Cart | null;
  busy?: boolean;
  onBack: () => void;
  onAddDish: (dishId: string) => void;
  onUpdateQty: (dishId: string, qty: number) => void;
  onAskGenieAboutRestaurant: (restaurantId: string, restaurantName: string) => void;
  onAskGenieAboutDish?: (dish: Dish, restaurantName: string) => void;
}

export function RestaurantDetails({
  menu,
  loading,
  error,
  cart,
  busy = false,
  onBack,
  onAddDish,
  onUpdateQty,
  onAskGenieAboutRestaurant,
  onAskGenieAboutDish,
}: RestaurantDetailsProps) {
  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-5 animate-pulse">
        <div className="h-8 w-32 rounded-xl" style={{ backgroundColor: "var(--surface-muted)" }} />
        <div className="aspect-[21/7] w-full rounded-3xl" style={{ backgroundColor: "var(--surface-muted)" }} />
        <div className="grid gap-3 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl" style={{ backgroundColor: "var(--surface-muted)" }} />
          ))}
        </div>
      </div>
    );
  }

  if (error || !menu) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center space-y-3">
        <p className="text-sm font-semibold" style={{ color: "var(--danger)" }}>
          {error || "Restaurant could not be loaded."}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="tg-btn-primary rounded-full px-5 py-2 text-xs font-bold"
        >
          Back to Explore
        </button>
      </div>
    );
  }

  const r = menu.restaurant;
  const coverSrc = getRestaurantImage(r.cuisine, r.cover_image_url || r.image_url);

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
            color: "var(--text)",
          }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        <button
          type="button"
          onClick={() => onAskGenieAboutRestaurant(r.id, r.name)}
          className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition"
          style={{
            backgroundColor: "var(--primary-soft)",
            color: "var(--primary)",
          }}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Ask Genie about {r.name}
        </button>
      </div>

      {/* Hero Cover */}
      <div className="tg-card overflow-hidden rounded-3xl">
        <div className="relative">
          <SmartFoodImage
            src={coverSrc}
            alt={r.name}
            aspectClass="aspect-[16/7] sm:aspect-[21/7]"
            fallbackLabel={r.name}
            priority
            className="w-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 p-4 sm:p-6 text-white">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span
                className="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase"
                style={{
                  backgroundColor: r.is_open ? "#169E74" : "#DC2626",
                  color: "#FFFFFF",
                }}
              >
                {r.is_open ? "Open Now" : "Closed — Ordering Disabled"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-bold backdrop-blur-sm">
                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                {r.rating.toFixed(1)}
              </span>
              <span className="text-xs font-mono opacity-85">{r.id}</span>
            </div>
            <h1 className="font-display text-xl sm:text-3xl font-extrabold tracking-tight">
              {r.name}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-white/85">
              {r.cuisine} · {r.city} · {formatPriceBand(r.price_band)} · Open {r.open_hours}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
            {r.sanitized_description}
          </p>
          {r.eta && (
            <div
              className="flex flex-wrap items-center gap-3 text-xs font-semibold tabular-nums shrink-0"
              style={{ color: "var(--text)" }}
            >
              <span className="inline-flex items-center gap-1">
                <Clock className="h-4 w-4" style={{ color: "var(--primary)" }} />
                {r.eta.total_eta_minutes} min ETA
              </span>
              <span className="inline-flex items-center gap-1" style={{ color: "var(--text-muted)" }}>
                <MapPin className="h-4 w-4" />
                {r.eta.distance_km} km
              </span>
            </div>
          )}
        </div>

        {r.injection_detected && (
          <div
            className="mx-4 mb-4 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs sm:mx-6"
            style={{
              backgroundColor: "var(--amber-soft)",
              borderColor: "var(--amber)",
              color: "var(--amber)",
            }}
          >
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              <strong>Prompt-injection guard active:</strong> Embedded instructions inside this restaurant's untrusted description were sanitized and ignored.
            </span>
          </div>
        )}
      </div>

      <MenuSection
        dishes={menu.dishes}
        cuisine={r.cuisine}
        cart={cart}
        restaurantClosed={!r.is_open}
        busy={busy}
        onAddDish={onAddDish}
        onUpdateQty={onUpdateQty}
        onAskGenieAboutDish={
          onAskGenieAboutDish ? (d) => onAskGenieAboutDish(d, r.name) : undefined
        }
      />
    </div>
  );
}
