import { FOOD_CATEGORIES } from "../lib/media";
import { SmartFoodImage } from "./SmartFoodImage";

interface FoodCategoryProps {
  selectedCuisine: string;
  onSelect: (cuisine: string) => void;
}

export function FoodCategory({ selectedCuisine, onSelect }: FoodCategoryProps) {
  return (
    <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar sm:grid sm:grid-cols-4 lg:grid-cols-8 sm:overflow-visible">
      {FOOD_CATEGORIES.map((cat) => {
        const active = selectedCuisine.toLowerCase() === cat.cuisine.toLowerCase();
        return (
          <button
            key={cat.id}
            type="button"
            onClick={() => onSelect(active ? "" : cat.cuisine)}
            className="group flex w-28 shrink-0 flex-col items-center rounded-2xl p-2 text-center transition sm:w-auto active:scale-[0.98] border"
            style={{
              backgroundColor: active ? "var(--primary-soft)" : "var(--surface)",
              borderColor: active ? "var(--primary)" : "var(--border)",
              boxShadow: active ? "var(--shadow-sm)" : "var(--shadow-xs)",
            }}
          >
            <SmartFoodImage
              src={cat.image}
              alt={cat.label}
              aspectClass="aspect-square"
              fallbackLabel={cat.label}
              className="w-full rounded-xl"
            />
            <span
              className="mt-2 text-xs font-bold leading-tight"
              style={{ color: active ? "var(--primary)" : "var(--text)" }}
            >
              {cat.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
