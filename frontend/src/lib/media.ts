// Curated original cuisine photography mapped to dataset cuisines and dishes.
// Note: Dataset records do not include restaurant-uploaded image URLs; these are
// curated category/cuisine visuals used with graceful fallback when image_url is absent.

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
    image: "/images/cuisine-biryani.jpg",
  },
  {
    id: "south-indian",
    label: "South Indian",
    cuisine: "South Indian",
    subtitle: "Dosas, idlis & chutneys",
    image: "/images/cuisine-south-indian.jpg",
  },
  {
    id: "north-indian",
    label: "North Indian",
    cuisine: "North Indian",
    subtitle: "Curries, naans & tandoor",
    image: "/images/cuisine-north-indian.jpg",
  },
  {
    id: "chinese",
    label: "Chinese",
    cuisine: "Chinese",
    subtitle: "Wok-tossed Indo-Chinese",
    image: "/images/cuisine-chinese.jpg",
  },
  {
    id: "street-food",
    label: "Street Food",
    cuisine: "Street Food",
    subtitle: "Chaat, pav bhaji & bites",
    image: "/images/cuisine-street-food.jpg",
  },
  {
    id: "healthy",
    label: "Healthy",
    cuisine: "Healthy",
    subtitle: "Salads, bowls & khichdi",
    image: "/images/cuisine-healthy.jpg",
  },
  {
    id: "desserts",
    label: "Desserts",
    cuisine: "Desserts",
    subtitle: "Mithai, rasmalai & more",
    image: "/images/cuisine-desserts.jpg",
  },
  {
    id: "seafood",
    label: "Seafood",
    cuisine: "Seafood",
    subtitle: "Coastal curries & grills",
    image: "/images/cuisine-seafood.jpg",
  },
];

export const HERO_IMAGE = "/images/hero-feast.jpg";

const CUISINE_IMAGE_MAP: Record<string, string> = {
  biryani: "/images/cuisine-biryani.jpg",
  "south indian": "/images/cuisine-south-indian.jpg",
  "north indian": "/images/cuisine-north-indian.jpg",
  chinese: "/images/cuisine-chinese.jpg",
  "street food": "/images/cuisine-street-food.jpg",
  healthy: "/images/cuisine-healthy.jpg",
  desserts: "/images/cuisine-desserts.jpg",
  seafood: "/images/cuisine-seafood.jpg",
};

export function getRestaurantImage(
  cuisine: string,
  explicitUrl?: string | null
): string {
  if (explicitUrl) return explicitUrl;
  return CUISINE_IMAGE_MAP[cuisine.trim().toLowerCase()] || "/images/hero-feast.jpg";
}

export function getDishImage(
  dishName: string,
  cuisineFallback = "",
  explicitUrl?: string | null
): string {
  if (explicitUrl) return explicitUrl;
  const low = dishName.toLowerCase();
  if (low.includes("biryani")) return "/images/cuisine-biryani.jpg";
  if (/(dosa|idli|vada|upma|lemon rice|chettinad)/.test(low))
    return "/images/cuisine-south-indian.jpg";
  if (/(noodle|manchurian|fried rice|schezwan|kung pao|chilli paneer)/.test(low))
    return "/images/cuisine-chinese.jpg";
  if (/(prawn|crab|fish)/.test(low)) return "/images/cuisine-seafood.jpg";
  if (/(gulab|rasmalai|brownie|custard|chikki)/.test(low))
    return "/images/cuisine-desserts.jpg";
  if (/(salad|quinoa|khichdi|sprouts|grilled chicken bowl)/.test(low))
    return "/images/cuisine-healthy.jpg";
  if (/(pani puri|bhel|pav bhaji|vada pav|dabeli|kathi roll)/.test(low))
    return "/images/cuisine-street-food.jpg";
  if (/(paneer|paratha|dal|chole|butter chicken|rogan josh|jeera)/.test(low))
    return "/images/cuisine-north-indian.jpg";
  return getRestaurantImage(cuisineFallback);
}

export function formatPriceBand(band: number): string {
  return "₹".repeat(Math.max(1, Math.min(4, band || 1)));
}
