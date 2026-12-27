import { useMemo, useState } from "react";
import type { Cart, Dish } from "../types";
import { DishCard } from "./DishCard";
import { SearchBar } from "./SearchBar";

interface MenuSectionProps {
  dishes: Dish[];
  cuisine: string;
  cart: Cart | null;
  restaurantClosed: boolean;
  busy?: boolean;
  onAddDish: (dishId: string) => void;
  onUpdateQty: (dishId: string, qty: number) => void;
  onAskGenieAboutDish?: (dish: Dish) => void;
}

export function MenuSection({
  dishes,
  cuisine,
  cart,
  restaurantClosed,
  busy = false,
  onAddDish,
  onUpdateQty,
  onAskGenieAboutDish,
}: MenuSectionProps) {
  const [query, setQuery] = useState("");
  const [vegFilter, setVegFilter] = useState<"all" | "veg" | "egg" | "nonveg">("all");
  const [jainOnly, setJainOnly] = useState(false);
  const [safeOnly, setSafeOnly] = useState(false);
  const [maxSpice, setMaxSpice] = useState<number | null>(null);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);

  const qtyByDish = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of cart?.items || []) {
      map[item.dish_id] = item.quantity;
    }
    return map;
  }, [cart]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dishes.filter((d) => {
      if (q && !d.name.toLowerCase().includes(q) && !d.id.toLowerCase().includes(q)) return false;
      if (vegFilter !== "all" && d.veg_type !== vegFilter) return false;
      if (jainOnly && !d.jain_friendly) return false;
      if (safeOnly && (!d.diet_compatible || !d.allergen_safe)) return false;
      if (maxSpice !== null && d.spice_level > maxSpice) return false;
      if (maxPrice !== null && d.price > maxPrice) return false;
      return true;
    });
  }, [dishes, query, vegFilter, jainOnly, safeOnly, maxSpice, maxPrice]);

  const groups = useMemo(() => {
    const compatible = filtered.filter((d) => d.diet_compatible && d.allergen_safe);
    const restricted = filtered.filter((d) => !d.diet_compatible || !d.allergen_safe);
    const sections: { title: string; items: Dish[] }[] = [];
    if (compatible.length > 0) {
      sections.push({
        title: `Compatible with your profile (${compatible.length})`,
        items: compatible,
      });
    }
    if (restricted.length > 0) {
      sections.push({
        title: `Restricted by diet or allergens (${restricted.length})`,
        items: restricted,
      });
    }
    return sections;
  }, [filtered]);

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3">
        <SearchBar
          value={query}
          onChange={setQuery}
          placeholder="Search dishes in this menu…"
        />

        <div className="flex flex-wrap gap-2">
          {(["all", "veg", "egg", "nonveg"] as const).map((v) => {
            const active = vegFilter === v;
            return (
              <button
                key={v}
                type="button"
                onClick={() => setVegFilter(v)}
                className="rounded-full border px-3 py-1.5 text-xs font-semibold transition"
                style={{
                  backgroundColor: active ? "var(--primary)" : "var(--surface)",
                  borderColor: active ? "var(--primary)" : "var(--border)",
                  color: active ? "#FFFFFF" : "var(--text-secondary)",
                }}
              >
                {v === "all" ? "All" : v === "veg" ? "Veg" : v === "egg" ? "Egg" : "Non-Veg"}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setJainOnly((p) => !p)}
            className="rounded-full border px-3 py-1.5 text-xs font-semibold transition"
            style={{
              backgroundColor: jainOnly ? "var(--mint)" : "var(--surface)",
              borderColor: jainOnly ? "var(--mint)" : "var(--border)",
              color: jainOnly ? "#FFFFFF" : "var(--text-secondary)",
            }}
          >
            Jain-friendly
          </button>

          <button
            type="button"
            onClick={() => setSafeOnly((p) => !p)}
            className="rounded-full border px-3 py-1.5 text-xs font-semibold transition"
            style={{
              backgroundColor: safeOnly ? "var(--mint)" : "var(--surface)",
              borderColor: safeOnly ? "var(--mint)" : "var(--border)",
              color: safeOnly ? "#FFFFFF" : "var(--text-secondary)",
            }}
          >
            Safe only
          </button>

          <button
            type="button"
            onClick={() => setMaxSpice((p) => (p === 2 ? null : 2))}
            className="rounded-full border px-3 py-1.5 text-xs font-semibold transition"
            style={{
              backgroundColor: maxSpice === 2 ? "var(--amber-soft)" : "var(--surface)",
              borderColor: maxSpice === 2 ? "var(--amber)" : "var(--border)",
              color: maxSpice === 2 ? "var(--amber)" : "var(--text-secondary)",
            }}
          >
            Mild (≤2/5)
          </button>

          <button
            type="button"
            onClick={() => setMaxPrice((p) => (p === 300 ? null : 300))}
            className="rounded-full border px-3 py-1.5 text-xs font-semibold transition"
            style={{
              backgroundColor: maxPrice === 300 ? "var(--amber-soft)" : "var(--surface)",
              borderColor: maxPrice === 300 ? "var(--amber)" : "var(--border)",
              color: maxPrice === 300 ? "var(--amber)" : "var(--text-secondary)",
            }}
          >
            Under ₹300
          </button>
        </div>
      </div>

      {groups.length === 0 ? (
        <div
          className="rounded-2xl border border-dashed p-10 text-center text-sm"
          style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
        >
          No dishes match your menu filters. Try clearing a filter.
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <div key={group.title} className="space-y-3">
              <h3
                className="font-display text-sm font-bold"
                style={{ color: "var(--text)" }}
              >
                {group.title}
              </h3>
              <div className="grid gap-3 md:grid-cols-2">
                {group.items.map((dish) => (
                  <DishCard
                    key={dish.id}
                    dish={dish}
                    cuisineFallback={cuisine}
                    quantityInCart={qtyByDish[dish.id] || 0}
                    restaurantClosed={restaurantClosed}
                    busy={busy}
                    onAdd={onAddDish}
                    onUpdateQty={onUpdateQty}
                    onAskGenie={onAskGenieAboutDish}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
