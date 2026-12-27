import { resolveMediaUrl } from "../api/client";

// Curated, genuinely licensed real food photography sourced from Wikimedia Commons
// (CC0 / CC BY / CC BY-SA / Public Domain — full attribution in /images/ATTRIBUTION.json).
// Note: Fictional dataset records do not contain restaurant-uploaded venue photos;
// these are verified real dish/cuisine photographs mapped per dish name and cuisine pool.

export const CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export interface FoodCategoryMeta {
  id: string;
  label: string;
  cuisine: string;
  subtitle: string;
  image: string;
}

export const FOOD_CATEGORIES: FoodCategoryMeta[] = [
  {
    id: "biryani",
    label: "Biryani",
    cuisine: "Biryani",
    subtitle: "Layered & aromatic",
    image: "/images/categories/biryani.jpg",
  },
  {
    id: "south-indian",
    label: "South Indian",
    cuisine: "South Indian",
    subtitle: "Dosas, idlis & chutneys",
    image: "/images/categories/south-indian.jpg",
  },
  {
    id: "north-indian",
    label: "North Indian",
    cuisine: "North Indian",
    subtitle: "Curries, naans & tandoor",
    image: "/images/categories/north-indian.jpg",
  },
  {
    id: "chinese",
    label: "Chinese",
    cuisine: "Chinese",
    subtitle: "Wok-tossed Indo-Chinese",
    image: "/images/categories/chinese.jpg",
  },
  {
    id: "street-food",
    label: "Street Food",
    cuisine: "Street Food",
    subtitle: "Chaat, pav bhaji & bites",
    image: "/images/categories/street-food.jpg",
  },
  {
    id: "healthy",
    label: "Healthy",
    cuisine: "Healthy",
    subtitle: "Salads, bowls & khichdi",
    image: "/images/categories/healthy.jpg",
  },
  {
    id: "desserts",
    label: "Desserts",
    cuisine: "Desserts",
    subtitle: "Mithai, rasmalai & more",
    image: "/images/categories/desserts.jpg",
  },
  {
    id: "seafood",
    label: "Seafood",
    cuisine: "Seafood",
    subtitle: "Coastal curries & grills",
    image: "/images/categories/seafood.jpg",
  },
];

export const HERO_IMAGE = "/images/hero-feast-real.jpg";

function slugify(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

const CUISINE_IMAGE_MAP: Record<string, string> = {
  biryani: "/images/categories/biryani.jpg",
  "south indian": "/images/categories/south-indian.jpg",
  "north indian": "/images/categories/north-indian.jpg",
  chinese: "/images/categories/chinese.jpg",
  "street food": "/images/categories/street-food.jpg",
  healthy: "/images/categories/healthy.jpg",
  desserts: "/images/categories/desserts.jpg",
  seafood: "/images/categories/seafood.jpg",
};

export function getRestaurantImage(
  cuisine: string,
  explicitUrl?: string | null
): string {
  const resolved = resolveMediaUrl(explicitUrl);
  if (resolved) return resolved;
  return CUISINE_IMAGE_MAP[cuisine.trim().toLowerCase()] || "/images/hero-feast-real.jpg";
}

export function getDishImage(
  dishName: string,
  cuisineFallback = "",
  explicitUrl?: string | null
): string {
  const resolved = resolveMediaUrl(explicitUrl);
  if (resolved) return resolved;
  const baseName = dishName.split(" (")[0].trim();
  const slug = slugify(baseName);
  if (slug) return `/images/dishes/${slug}.jpg`;
  return getRestaurantImage(cuisineFallback);
}

export function formatPriceBand(band: number): string {
  return "₹".repeat(Math.max(1, Math.min(4, band || 1)));
}
