import { Compass, Home, Package, ShoppingBag, Sparkles } from "lucide-react";
import type { AppView } from "../types";

interface MobileNavigationProps {
  view: AppView;
  cartCount: number;
  orderCount: number;
  onNavigate: (view: AppView) => void;
  onOpenCart: () => void;
}

export function MobileNavigation({
  view,
  cartCount,
  orderCount,
  onNavigate,
  onOpenCart,
}: MobileNavigationProps) {
  const items: {
    key: string;
    label: string;
    Icon: typeof Home;
    active: boolean;
    badge?: number;
    onClick: () => void;
  }[] = [
    {
      key: "home",
      label: "Home",
      Icon: Home,
      active: view === "home",
      onClick: () => onNavigate("home"),
    },
    {
      key: "explore",
      label: "Explore",
      Icon: Compass,
      active: view === "explore" || view === "restaurant" || view === "search",
      onClick: () => onNavigate("explore"),
    },
    {
      key: "genie",
      label: "Genie AI",
      Icon: Sparkles,
      active: view === "genie",
      onClick: () => onNavigate("genie"),
    },
    {
      key: "orders",
      label: "Orders",
      Icon: Package,
      active: view === "orders",
      badge: orderCount,
      onClick: () => onNavigate("orders"),
    },
    {
      key: "cart",
      label: "Cart",
      Icon: ShoppingBag,
      active: false,
      badge: cartCount,
      onClick: onOpenCart,
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-30 border-t lg:hidden safe-bottom backdrop-blur-md"
      style={{
        backgroundColor: "color-mix(in srgb, var(--surface) 95%, transparent)",
        borderColor: "var(--border)",
      }}
    >
      <div className="mx-auto grid max-w-lg grid-cols-5">
        {items.map(({ key, label, Icon, active, badge, onClick }) => (
          <button
            key={key}
            type="button"
            onClick={onClick}
            className="relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition active:scale-95"
            style={{
              color:
                key === "genie"
                  ? "var(--primary)"
                  : active
                  ? "var(--primary)"
                  : "var(--text-muted)",
            }}
          >
            <span
              className="relative flex h-7 w-7 items-center justify-center rounded-full"
              style={{
                backgroundColor:
                  key === "genie" && active
                    ? "var(--primary)"
                    : active
                    ? "var(--primary-soft)"
                    : "transparent",
                color:
                  key === "genie" && active
                    ? "#FFFFFF"
                    : key === "genie"
                    ? "var(--primary)"
                    : active
                    ? "var(--primary)"
                    : "var(--text-muted)",
              }}
            >
              <Icon className="h-[18px] w-[18px]" />
              {badge !== undefined && badge > 0 && (
                <span
                  className="absolute -top-1 -right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-bold text-white tabular-nums"
                  style={{ backgroundColor: "var(--primary)" }}
                >
                  {badge}
                </span>
              )}
            </span>
            <span>{label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
