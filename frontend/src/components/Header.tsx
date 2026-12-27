import {
  LifeBuoy,
  MapPin,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  User,
} from "lucide-react";
import { CITIES } from "../lib/media";
import type { AppView, ThemeMode, UserProfile } from "../types";
import { BrandLogo } from "./BrandLogo";
import { ThemeSelector } from "./ThemeSelector";

interface HeaderProps {
  view: AppView;
  city: string;
  profile: UserProfile | null;
  cartCount: number;
  orderCount: number;
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onCityChange: (city: string) => void;
  onNavigate: (view: AppView) => void;
  onOpenCart: () => void;
  onOpenAuth: () => void;
}

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "explore", label: "Explore" },
  { id: "genie", label: "Genie AI" },
  { id: "orders", label: "Orders" },
  { id: "support", label: "Support" },
];

export function Header({
  view,
  city,
  profile,
  cartCount,
  orderCount,
  theme,
  onThemeChange,
  onCityChange,
  onNavigate,
  onOpenCart,
  onOpenAuth,
}: HeaderProps) {
  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-md"
      style={{
        backgroundColor: "color-mix(in srgb, var(--surface) 88%, transparent)",
        borderColor: "var(--border)",
      }}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:px-5 lg:px-6">
        {/* Left: Brand + City */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate("home")}
            className="shrink-0 focus:outline-none focus-visible:ring-2 rounded-xl"
            aria-label="Go to Twiggy Genie Home"
          >
            <span className="hidden sm:inline-flex">
              <BrandLogo compact={false} />
            </span>
            <span className="inline-flex sm:hidden">
              <BrandLogo compact={true} />
            </span>
          </button>

          <label
            className="flex items-center gap-1 rounded-full border px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold min-w-0 shrink"
            style={{
              backgroundColor: "var(--surface-muted)",
              borderColor: "var(--border)",
              color: "var(--text)",
            }}
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--primary)" }} />
            <span className="sr-only">Delivery city</span>
            <select
              value={city}
              onChange={(e) => onCityChange(e.target.value)}
              className="bg-transparent text-[11px] sm:text-xs font-semibold focus:outline-none cursor-pointer pr-0.5 max-w-[76px] sm:max-w-none truncate"
              style={{ color: "var(--text)" }}
            >
              {CITIES.map((c) => (
                <option key={c} value={c} style={{ backgroundColor: "var(--surface)", color: "var(--text)" }}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Center: Desktop Nav */}
        <nav className="hidden lg:flex items-center gap-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const active =
              view === item.id || (view === "restaurant" && item.id === "explore");
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className="relative flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold transition"
                style={{
                  backgroundColor: active ? "var(--primary-soft)" : "transparent",
                  color: active ? "var(--primary)" : "var(--text-secondary)",
                }}
              >
                {item.id === "genie" && <Sparkles className="h-3.5 w-3.5" />}
                <span>{item.label}</span>
                {item.id === "orders" && orderCount > 0 && (
                  <span
                    className="ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums"
                    style={{
                      backgroundColor: "var(--mint-soft)",
                      color: "var(--mint-text)",
                    }}
                  >
                    {orderCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Search, Theme, Cart, Profile/Login */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate("search")}
            aria-label="Search restaurants and dishes"
            title="Search"
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border transition shrink-0"
            style={{
              backgroundColor: view === "search" ? "var(--primary-soft)" : "var(--surface)",
              borderColor: view === "search" ? "var(--primary)" : "var(--border)",
              color: view === "search" ? "var(--primary)" : "var(--text-secondary)",
            }}
          >
            <Search className="h-4 w-4" />
          </button>

          <ThemeSelector theme={theme} onChange={onThemeChange} />

          <button
            type="button"
            onClick={() => onNavigate("support")}
            aria-label="Help and Support"
            title="Help & Support"
            className="hidden sm:flex lg:hidden h-9 w-9 items-center justify-center rounded-full border transition shrink-0"
            style={{
              backgroundColor: view === "support" ? "var(--primary-soft)" : "var(--surface)",
              borderColor: view === "support" ? "var(--primary)" : "var(--border)",
              color: view === "support" ? "var(--primary)" : "var(--text-secondary)",
            }}
          >
            <LifeBuoy className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate("settings")}
            aria-label="Settings"
            title="Settings"
            className="hidden sm:flex h-9 w-9 items-center justify-center rounded-full border transition shrink-0"
            style={{
              backgroundColor: view === "settings" ? "var(--primary-soft)" : "var(--surface)",
              borderColor: view === "settings" ? "var(--primary)" : "var(--border)",
              color: view === "settings" ? "var(--primary)" : "var(--text-secondary)",
            }}
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Open cart (${cartCount} items)`}
            className="relative hidden md:flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition"
            style={{
              backgroundColor: cartCount > 0 ? "var(--primary)" : "var(--surface)",
              borderColor: cartCount > 0 ? "var(--primary)" : "var(--border)",
              color: cartCount > 0 ? "#FFFFFF" : "var(--text)",
            }}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Cart</span>
            <span className="tabular-nums">({cartCount})</span>
          </button>

          {profile ? (
            <button
              type="button"
              onClick={() => onNavigate("profile")}
              aria-label="Open profile"
              className="flex h-9 items-center gap-1.5 rounded-full border px-2.5 sm:px-3 text-xs font-semibold transition"
              style={{
                backgroundColor: view === "profile" ? "var(--mint-soft)" : "var(--surface)",
                borderColor: view === "profile" ? "var(--mint)" : "var(--border)",
                color: "var(--text)",
              }}
            >
              <User className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--mint-text)" }} />
              <span className="hidden md:inline max-w-[96px] truncate">
                {profile.full_name.split(" ")[0]}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="tg-btn-primary h-9 rounded-full px-3.5 text-xs font-bold"
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
