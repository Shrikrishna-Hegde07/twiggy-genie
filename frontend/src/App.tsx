import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Flame, RotateCcw, ShieldCheck, Sparkles, Star } from "lucide-react";
import { ApiError, api, setUnauthorizedHandler, streamChat } from "./api/client";
import { AuthModal } from "./components/AuthModal";
import { CartContent, CartDrawer } from "./components/CartDrawer";
import { CheckoutPage } from "./components/CheckoutPage";
import { FoodCategory } from "./components/FoodCategory";
import { Footer } from "./components/Footer";
import { GenieChat } from "./components/GenieChat";
import { Header } from "./components/Header";
import { MobileNavigation } from "./components/MobileNavigation";
import { OrderConfirmationPage } from "./components/OrderConfirmationPage";
import { OrderTracker } from "./components/OrderTracker";
import { ProfileView } from "./components/ProfileModal";
import { RestaurantCard } from "./components/RestaurantCard";
import { RestaurantDetails } from "./components/RestaurantDetails";
import { SearchBar } from "./components/SearchBar";
import { SettingsPage } from "./components/SettingsPage";
import { SmartFoodImage } from "./components/SmartFoodImage";
import { SupportPage } from "./components/SupportPage";
import { WelcomeChoice } from "./components/WelcomeChoice";
import { HERO_IMAGE } from "./lib/media";
import type {
  AppView,
  Cart,
  ChatMessage,
  ConversationSummary,
  Dish,
  EntryMode,
  MenuResponse,
  Order,
  OrderPreview,
  RestaurantSummary,
  SupportDraft,
  ThemeMode,
  ToolTraceEntry,
  UIPayload,
  UserProfile,
} from "./types";

const TOKEN_KEY = "twiggy_genie_token";
const THEME_KEY = "twiggy_genie_theme";
const ENTRY_MODE_KEY = "twiggy_genie_entry_mode";
const RECENT_VIEWED_KEY = "twiggy_genie_recently_viewed";

function applyTheme(mode: ThemeMode) {
  const prefersDark =
    window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = mode === "dark" || (mode === "system" && prefersDark);
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.style.colorScheme = isDark ? "dark" : "light";
}

function getSavedEntryMode(): EntryMode | null {
  const raw = localStorage.getItem(ENTRY_MODE_KEY);
  return raw === "genie" || raw === "explore" ? raw : null;
}

function parseHash(): { view: AppView | null; restaurantId: string | null } {
  const raw = window.location.hash.replace(/^#/, "").trim();
  if (raw.startsWith("restaurant/")) {
    return { view: "restaurant", restaurantId: raw.slice("restaurant/".length) || null };
  }
  if (
    [
      "welcome",
      "home",
      "explore",
      "search",
      "genie",
      "cart",
      "checkout",
      "confirmation",
      "orders",
      "support",
      "profile",
      "preferences",
      "settings",
    ].includes(raw)
  ) {
    return { view: raw as AppView, restaurantId: null };
  }
  return { view: null, restaurantId: null };
}

export function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "light" || saved === "dark" || saved === "system" ? saved : "system";
  });
  const [entryMode, setEntryMode] = useState<EntryMode | null>(() => getSavedEntryMode());
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [selectedCity, setSelectedCity] = useState("Bengaluru");

  // Navigation: first-time users without saved preference land on "welcome"!
  const initialRoute = useMemo(() => parseHash(), []);
  const [view, setView] = useState<AppView>(() => {
    if (initialRoute.view) return initialRoute.view;
    const savedMode = getSavedEntryMode();
    if (savedMode === "genie") return "genie";
    if (savedMode === "explore") return "home";
    return "welcome";
  });
  const [activeRestaurantId, setActiveRestaurantId] = useState<string | null>(
    initialRoute.restaurantId
  );

  // Commerce & discovery state (ONE shared backend system for both modes!)
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [restaurantsLoading, setRestaurantsLoading] = useState(false);
  const [cuisineFilter, setCuisineFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [safeOnly, setSafeOnly] = useState(false);
  const [sortMode, setSortMode] = useState<"rating" | "eta" | "price">("rating");
  const [maxPriceBand, setMaxPriceBand] = useState<number | null>(null);
  const [minRating, setMinRating] = useState<number | null>(null);
  const [maxEtaMinutes, setMaxEtaMinutes] = useState<number | null>(null);
  const [maxBudget, setMaxBudget] = useState<number | null>(null);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);

  const [cart, setCart] = useState<Cart | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [busyCart, setBusyCart] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);

  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [lastConfirmedOrder, setLastConfirmedOrder] = useState<Order | null>(null);
  const [supportDraft, setSupportDraft] = useState<SupportDraft | null>(null);

  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_VIEWED_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Chat state
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);

  // UI overlays
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => setToast((cur) => (cur === text ? null : cur)), 3600);
  }, []);

  // Theme persistence + OS listener
  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem(THEME_KEY, theme);
    if (theme !== "system" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => applyTheme("system");
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [theme]);

  // URL hash sync
  const navigate = useCallback((nextView: AppView, restaurantId: string | null = null) => {
    setView(nextView);
    setActiveRestaurantId(restaurantId);
    const hash =
      nextView === "restaurant" && restaurantId
        ? `#restaurant/${restaurantId}`
        : `#${nextView}`;
    if (window.location.hash !== hash) {
      window.history.pushState(null, "", hash);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  useEffect(() => {
    const onHash = () => {
      const parsed = parseHash();
      if (parsed.view) {
        setView(parsed.view);
        setActiveRestaurantId(parsed.restaurantId);
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const handleEntryModeChange = useCallback((mode: EntryMode | null) => {
    setEntryMode(mode);
    if (mode) localStorage.setItem(ENTRY_MODE_KEY, mode);
    else localStorage.removeItem(ENTRY_MODE_KEY);
  }, []);

  const handleWelcomeSelect = (mode: EntryMode) => {
    handleEntryModeChange(mode);
    if (!token) {
      setShowAuthModal(true);
      return;
    }
    navigate(mode === "genie" ? "genie" : "home");
    notify(mode === "genie" ? "Opened Genie AI mode (saved as default)" : "Opened Explore mode (saved as default)");
  };

  const refreshCore = useCallback(async (tok: string) => {
    const [convs, crt, ords] = await Promise.all([
      api.listConversations(tok),
      api.getCart(tok),
      api.listOrders(tok),
    ]);
    setConversations(convs);
    setCart(crt);
    setOrders(ords);
    setBackendError(null);
  }, []);

  const clearSessionState = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setProfile(null);
    setConversations([]);
    setActiveConvId(null);
    setMessages([]);
    setCart(null);
    setPreview(null);
    setOrders([]);
    setRestaurants([]);
    setMenu(null);
    setMenuError(null);
    setActiveRestaurantId(null);
    setLastConfirmedOrder(null);
    setSupportDraft(null);
    setCartDrawerOpen(false);
    setBackendError(null);
  }, []);

  // Centralized 401 handler for expired/invalid JWTs during ANY active API or SSE call
  useEffect(() => {
    setUnauthorizedHandler((err) => {
      clearSessionState();
      setShowAuthModal(true);
      notify(err.message || "Your session expired. Please sign in again.");
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSessionState, notify]);

  // Boot session
  useEffect(() => {
    if (!token) return;
    let active = true;
    api
      .getProfile(token)
      .then((prof) => {
        if (!active) return;
        setProfile(prof);
        setSelectedCity(prof.city);
        setBackendError(null);
        return refreshCore(token);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.isUnauthorized) {
          clearSessionState();
          setShowAuthModal(true);
          return;
        }
        // Keep token intact on transient network failure so user can retry without losing session
        setBackendError(
          err instanceof Error
            ? err.message
            : "Unable to reach the Twiggy Genie backend."
        );
      });
    return () => {
      active = false;
    };
  }, [token, refreshCore, clearSessionState, retryTick]);

  // Fetch real restaurants whenever city/filters/auth change
  useEffect(() => {
    if (!token) return;
    let active = true;
    setRestaurantsLoading(true);
    api
      .getRestaurants(token, {
        city: selectedCity,
        cuisine: cuisineFilter || undefined,
        query: view === "search" ? searchQuery || undefined : undefined,
        only_open: onlyOpen,
        min_rating: minRating || undefined,
        max_price_band: maxPriceBand || undefined,
        max_budget: maxBudget || undefined,
        max_eta_minutes: maxEtaMinutes || undefined,
        respect_user_constraints: safeOnly,
        limit: 40,
      })
      .then((rows) => {
        if (!active) return;
        setRestaurants(rows);
        setBackendError(null);
      })
      .catch((err) => {
        if (!active) return;
        setRestaurants([]);
        if (err instanceof ApiError && err.isNetworkError) {
          setBackendError(err.message);
        } else {
          notify(err instanceof Error ? err.message : "Could not load restaurants.");
        }
      })
      .finally(() => {
        if (active) setRestaurantsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    token,
    selectedCity,
    cuisineFilter,
    searchQuery,
    view,
    onlyOpen,
    minRating,
    maxPriceBand,
    maxBudget,
    maxEtaMinutes,
    safeOnly,
    retryTick,
    notify,
  ]);

  // Fetch restaurant menu when viewing restaurant details
  useEffect(() => {
    if (!token || view !== "restaurant" || !activeRestaurantId) return;
    let active = true;
    setMenuLoading(true);
    setMenuError(null);
    api
      .getMenu(token, activeRestaurantId)
      .then((data) => {
        if (active) {
          setMenu(data);
          setRecentlyViewedIds((prev) => {
            const next = [activeRestaurantId, ...prev.filter((x) => x !== activeRestaurantId)].slice(0, 6);
            localStorage.setItem(RECENT_VIEWED_KEY, JSON.stringify(next));
            return next;
          });
        }
      })
      .catch((err) => {
        if (active) setMenuError(err instanceof Error ? err.message : "Failed to load menu");
      })
      .finally(() => {
        if (active) setMenuLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, view, activeRestaurantId]);

  // Fallback poll while on Orders page (primary active order streams live over SSE!)
  useEffect(() => {
    if (!token || view !== "orders") return;
    const id = setInterval(() => {
      api.listOrders(token).then(setOrders).catch(() => {});
    }, 10000);
    return () => clearInterval(id);
  }, [token, view]);

  const handleOrderUpdated = useCallback((updated: Order) => {
    setOrders((prev) => {
      const idx = prev.findIndex((o) => o.order_id === updated.order_id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  }, []);

  const sortedRestaurants = useMemo(() => {
    const copy = [...restaurants];
    copy.sort((a, b) => {
      if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
      if (sortMode === "eta") {
        return (a.eta?.total_eta_minutes ?? 999) - (b.eta?.total_eta_minutes ?? 999);
      }
      if (sortMode === "price") {
        return (a.min_dish_price ?? 9999) - (b.min_dish_price ?? 9999);
      }
      return b.rating - a.rating;
    });
    return copy;
  }, [restaurants, sortMode]);

  const recentlyViewedRestaurants = useMemo(() => {
    const byId = new Map(restaurants.map((r) => [r.id, r]));
    return recentlyViewedIds
      .map((id) => byId.get(id))
      .filter((x): x is RestaurantSummary => Boolean(x))
      .slice(0, 4);
  }, [recentlyViewedIds, restaurants]);

  const recentlyOrderedItems = useMemo(() => {
    const seen = new Set<string>();
    const list: { dish_id: string; dish_name: string; restaurant_id: string; restaurant_name: string }[] = [];
    for (const o of orders) {
      for (const i of o.items) {
        if (seen.has(i.dish_id)) continue;
        seen.add(i.dish_id);
        list.push({
          dish_id: i.dish_id,
          dish_name: i.dish_name,
          restaurant_id: o.restaurant_id,
          restaurant_name: o.restaurant_name,
        });
        if (list.length >= 6) return list;
      }
    }
    return list;
  }, [orders]);

  // Auth handlers
  const handleAuthenticated = (tok: string, user: UserProfile) => {
    localStorage.setItem(TOKEN_KEY, tok);
    setToken(tok);
    setProfile(user);
    setSelectedCity(user.city);
    setMessages([]);
    setActiveConvId(null);
    setPreview(null);
    setShowAuthModal(false);
    const saved = getSavedEntryMode();
    if (saved === "genie") navigate("genie");
    else if (saved === "explore") navigate("home");
    else navigate("welcome");
    notify(`Signed in as ${user.full_name}`);
  };

  const handleLogout = () => {
    clearSessionState();
    navigate("welcome");
  };

  const handleCityChange = async (nextCity: string) => {
    const previousCity = selectedCity;
    setSelectedCity(nextCity);
    if (token && profile) {
      try {
        const updated = await api.updateProfile(token, { city: nextCity });
        setProfile(updated);
      } catch (err) {
        setSelectedCity(previousCity);
        notify(
          err instanceof Error
            ? err.message
            : "Could not save city change to your profile."
        );
      }
    }
  };

  // Shared Cart handlers (both manual browsing AND Genie AI read/write this exact cart!)
  const handleAddDish = async (dishId: string) => {
    if (!token) {
      setShowAuthModal(true);
      return;
    }
    setBusyCart(true);
    try {
      const updated = await api.addToCart(token, dishId, 1, "add");
      setCart(updated);
      setPreview(null);
      notify("Added to your cart");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not add dish");
    } finally {
      setBusyCart(false);
    }
  };

  const handleUpdateQty = async (dishId: string, qty: number) => {
    if (!token) return;
    setBusyCart(true);
    try {
      const updated = await api.updateCartItem(token, dishId, Math.max(0, qty));
      setCart(updated);
      setPreview(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not update quantity");
    } finally {
      setBusyCart(false);
    }
  };

  const handleClearCart = async () => {
    if (!token) return;
    setBusyCart(true);
    try {
      setCart(await api.clearCart(token));
      setPreview(null);
      notify("Cart cleared");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not clear cart");
    } finally {
      setBusyCart(false);
    }
  };

  const handlePreviewOrder = async () => {
    if (!token) return;
    setBusyCart(true);
    try {
      const p = await api.previewOrder(token);
      setPreview(p);
      notify("Preview validated with single-use confirmation ID");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Preview failed");
    } finally {
      setBusyCart(false);
    }
  };

  const handlePlaceOrder = async (hvOk: boolean, budgetOk: boolean) => {
    if (!token || !preview) return;
    setBusyCart(true);
    try {
      const order = await api.placeOrder(token, preview.confirmation_id, hvOk, budgetOk);
      setPreview(null);
      setLastConfirmedOrder(order);
      setCartDrawerOpen(false);
      await refreshCore(token);
      navigate("confirmation");
      notify(`Order ${order.order_id} placed!`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Order placement failed");
    } finally {
      setBusyCart(false);
    }
  };

  const handleRefreshOrders = async () => {
    if (!token) return;
    setOrdersLoading(true);
    try {
      setOrders(await api.listOrders(token));
      setBackendError(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not refresh orders");
    } finally {
      setOrdersLoading(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!token) return;
    try {
      await api.cancelOrder(token, orderId);
      setOrders(await api.listOrders(token));
      notify(`Order ${orderId} cancelled`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Cancel failed");
    }
  };

  // Conversation & SSE chat handlers
  const handleSelectConversation = async (id: string) => {
    if (!token) return;
    try {
      const detail = await api.getConversation(token, id);
      setActiveConvId(detail.id);
      setMessages(detail.messages);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not open conversation");
    }
  };

  const handleNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setPreview(null);
  };

  const handleDeleteConversation = async (id: string) => {
    if (!token) return;
    try {
      await api.deleteConversation(token, id);
      if (activeConvId === id) handleNewChat();
      setConversations(await api.listConversations(token));
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not delete conversation");
    }
  };

  const handleSendMessage = async (text: string) => {
    if (!token) {
      setShowAuthModal(true);
      return;
    }
    if (streaming) return;

    const userMsg: ChatMessage = {
      id: `local-u-${Date.now()}`,
      role: "user",
      content: text,
      tool_trace: [],
      ui_payload: {},
      created_at: new Date().toISOString(),
    };
    const tempId = `local-a-${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: tempId,
      role: "assistant",
      content: "",
      tool_trace: [],
      ui_payload: {},
      created_at: new Date().toISOString(),
      streaming: true,
    };
    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setStreaming(true);

    try {
      await streamChat(token, activeConvId, text, {
        onMeta: (data) => setActiveConvId(data.conversation_id),
        onToolStart: (data) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempId
                ? {
                    ...m,
                    tool_trace: [
                      ...m.tool_trace,
                      { tool: data.tool, arguments: data.arguments, running: true },
                    ],
                  }
                : m
            )
          );
        },
        onToolResult: (data) => {
          const doneEntry: ToolTraceEntry = {
            tool: data.tool,
            arguments: data.arguments,
            ok: data.ok,
            running: false,
            duration_ms: data.duration_ms,
            summary: data.summary,
            error_code: data.error_code,
          };
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== tempId) return m;
              const next = [...m.tool_trace];
              const idx = next.findIndex((t) => t.running && t.tool === data.tool);
              if (idx >= 0) next[idx] = doneEntry;
              else next.push(doneEntry);
              return { ...m, tool_trace: next };
            })
          );
        },
        onUiPayload: (raw) => {
          const payload = raw as UIPayload;
          if (payload.cart) setCart(payload.cart);
          if (payload.preview) setPreview(payload.preview);
          if (payload.order) {
            setPreview(null);
            setLastConfirmedOrder(payload.order);
            notify(`Order ${payload.order.order_id}: ${payload.order.status}`);
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempId
                ? { ...m, ui_payload: { ...m.ui_payload, ...payload } }
                : m
            )
          );
        },
        onToken: (chunk) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempId ? { ...m, content: m.content + chunk } : m
            )
          );
        },
        onDone: (data) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempId
                ? { ...m, id: data.message_id, content: data.reply, streaming: false }
                : m
            )
          );
          setActiveConvId(data.conversation_id);
        },
      });
      await refreshCore(token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to stream response";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempId ? { ...m, content: `Error: ${msg}`, streaming: false } : m
        )
      );
    } finally {
      setStreaming(false);
    }
  };

  const openRestaurant = (restaurantId: string) => {
    navigate("restaurant", restaurantId);
  };

  const handleCategorySelect = (cuisine: string) => {
    setCuisineFilter(cuisine);
    if (view === "home") navigate("explore");
  };

  const handleAskGenieAboutRestaurant = (restaurantId: string, restaurantName: string) => {
    navigate("genie");
    setTimeout(() => {
      handleSendMessage(`Show me safe dishes from ${restaurantName} (${restaurantId})`);
    }, 80);
  };

  const handleAskGenieAboutDish = (dish: Dish, restaurantName: string) => {
    navigate("genie");
    setTimeout(() => {
      handleSendMessage(
        `Check if ${dish.name} from ${restaurantName} is safe for my allergens and suggest a cheaper or less spicy alternative if needed.`
      );
    }, 80);
  };

  const handleAskGenieReviewCart = () => {
    setCartDrawerOpen(false);
    navigate("genie");
    setTimeout(() => {
      handleSendMessage("View my cart and check my current items for safety and budget");
    }, 80);
  };

  const cartCount = cart?.item_count || 0;

  // Unauthenticated Welcome Experience ("What would you like to do today?")
  if (!token || !profile) {
    return (
      <div className="min-h-screen flex flex-col" style={{ backgroundColor: "var(--bg)", color: "var(--text)" }}>
        <Header
          view="welcome"
          city={selectedCity}
          profile={null}
          cartCount={0}
          orderCount={0}
          theme={theme}
          onThemeChange={setTheme}
          onCityChange={setSelectedCity}
          onNavigate={() => setShowAuthModal(true)}
          onOpenCart={() => setShowAuthModal(true)}
          onOpenAuth={() => setShowAuthModal(true)}
        />
        <main className="flex-1">
          {backendError && (
            <div
              role="alert"
              className="mx-auto mt-4 max-w-4xl rounded-2xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2"
              style={{
                backgroundColor: "var(--danger-soft)",
                borderColor: "var(--danger)",
                color: "var(--danger)",
              }}
            >
              <span className="font-semibold">{backendError}</span>
              <button
                type="button"
                onClick={() => setRetryTick((t) => t + 1)}
                className="rounded-full border px-3 py-1 font-bold"
                style={{ borderColor: "var(--danger)", backgroundColor: "var(--surface)" }}
              >
                Retry connection
              </button>
            </div>
          )}
          <WelcomeChoice onSelect={handleWelcomeSelect} currentMode={entryMode} />
        </main>
        <Footer onNavigate={() => setShowAuthModal(true)} />
        {showAuthModal && (
          <AuthModal
            onAuthenticated={handleAuthenticated}
            onClose={() => setShowAuthModal(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col overflow-x-hidden"
      style={{ backgroundColor: "var(--bg)", color: "var(--text)" }}
    >
      <Header
        view={view}
        city={selectedCity}
        profile={profile}
        cartCount={cartCount}
        orderCount={orders.length}
        theme={theme}
        onThemeChange={setTheme}
        onCityChange={handleCityChange}
        onNavigate={(v) => navigate(v)}
        onOpenCart={() => setCartDrawerOpen(true)}
        onOpenAuth={() => setShowAuthModal(true)}
      />

      <div className="flex-1">
        {backendError && (
          <div
            role="alert"
            className="mx-auto mt-3 max-w-7xl px-4 sm:px-6"
          >
            <div
              className="rounded-2xl border px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
              style={{
                backgroundColor: "var(--danger-soft)",
                borderColor: "var(--danger)",
                color: "var(--danger)",
              }}
            >
              <span className="font-semibold">{backendError}</span>
              <button
                type="button"
                onClick={() => {
                  setRetryTick((t) => t + 1);
                  if (token) refreshCore(token).catch(() => {});
                }}
                className="rounded-full border px-3 py-1 font-bold"
                style={{ borderColor: "var(--danger)", backgroundColor: "var(--surface)" }}
              >
                Retry
              </button>
            </div>
          </div>
        )}
        {/* ==================== WELCOME / ENTRY SELECTION ==================== */}
        {view === "welcome" && (
          <WelcomeChoice onSelect={handleWelcomeSelect} currentMode={entryMode} />
        )}

        {/* ==================== HOME (BALANCED DISCOVERY + GENIE ENTRY) ==================== */}
        {view === "home" && (
          <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-10 pb-24 lg:pb-8">
            {/* Hero banner with BOTH paths equally accessible */}
            <section className="grid gap-6 lg:grid-cols-12 items-center">
              <div className="lg:col-span-7 space-y-4">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold"
                  style={{ backgroundColor: "var(--mint-soft)", color: "var(--mint-text)" }}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {selectedCity} · {profile.diet} profile
                  {profile.allergens.length > 0 ? ` · blocking ${profile.allergens.join(", ")}` : ""}
                </span>
                <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.08]">
                  Your food, your way.{" "}
                  <span style={{ color: "var(--primary)" }}>Explore manually</span> or ask Genie.
                </h1>
                <p className="text-xs sm:text-sm max-w-xl leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Browse 120 restaurants and 3,000 dishes with individual dish photography, or let Genie find, safety-check, and prepare your cart over{" "}
                  <code className="rounded px-1.5 py-0.5 font-mono text-[11px]" style={{ backgroundColor: "var(--surface-muted)", color: "var(--text)" }}>
                    /mcp
                  </code>
                  .
                </p>

                <SearchBar
                  value={searchQuery}
                  onChange={setSearchQuery}
                  onSubmit={() => navigate("search")}
                  placeholder="Search biryani, dosa, paneer, or restaurant…"
                  className="max-w-xl"
                />

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => navigate("genie")}
                    className="tg-btn-primary inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-extrabold"
                  >
                    <Sparkles className="h-4 w-4" />
                    Order with Genie
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("explore")}
                    className="inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-xs font-extrabold transition"
                    style={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border)",
                      color: "var(--text)",
                    }}
                  >
                    Explore Restaurants
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="tg-card overflow-hidden rounded-3xl">
                  <SmartFoodImage
                    src={HERO_IMAGE}
                    alt="Real Indian food feast spread"
                    aspectClass="aspect-[16/10]"
                    priority
                    className="w-full"
                  />
                </div>
              </div>
            </section>

            {/* Food Categories */}
            <section className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg sm:text-xl font-extrabold">
                  Browse by cuisine
                </h2>
                <button
                  type="button"
                  onClick={() => navigate("explore")}
                  className="inline-flex items-center gap-1 text-xs font-bold"
                  style={{ color: "var(--primary)" }}
                >
                  Explore all
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <FoodCategory selectedCuisine={cuisineFilter} onSelect={handleCategorySelect} />
            </section>

            {/* Recently Viewed Restaurants */}
            {recentlyViewedRestaurants.length > 0 && (
              <section className="space-y-3.5">
                <h2 className="font-display text-lg sm:text-xl font-extrabold">
                  Recently viewed
                </h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {recentlyViewedRestaurants.map((r) => (
                    <RestaurantCard key={r.id} restaurant={r} onOpen={openRestaurant} compact />
                  ))}
                </div>
              </section>
            )}

            {/* Recently Ordered Items */}
            {recentlyOrderedItems.length > 0 && (
              <section className="space-y-3.5">
                <h2 className="font-display text-lg sm:text-xl font-extrabold">
                  Order again
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {recentlyOrderedItems.map((item) => (
                    <div key={item.dish_id} className="tg-card flex items-center justify-between gap-3 rounded-2xl p-3.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{item.dish_name}</p>
                        <p className="truncate text-xs" style={{ color: "var(--text-secondary)" }}>
                          {item.restaurant_name}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddDish(item.dish_id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold"
                        style={{ backgroundColor: "var(--primary-soft)", color: "var(--primary)" }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reorder
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Featured / Top-Rated Restaurants */}
            <section className="space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-lg sm:text-xl font-extrabold">
                    Top-rated in {selectedCity}
                  </h2>
                  <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                    Real licensed cuisine photography · Live Haversine ETAs &amp; safe-dish counts
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCuisineFilter("");
                    navigate("explore");
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold"
                  style={{ color: "var(--primary)" }}
                >
                  See all
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              {restaurantsLoading ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-60 rounded-2xl animate-pulse" style={{ backgroundColor: "var(--surface-muted)" }} />
                  ))}
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {sortedRestaurants.slice(0, 8).map((r) => (
                    <RestaurantCard key={r.id} restaurant={r} onOpen={openRestaurant} compact />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ==================== EXPLORE ==================== */}
        {view === "explore" && (
          <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6 pb-24 lg:pb-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
                  Explore {selectedCity}
                </h1>
                <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
                  {sortedRestaurants.length} restaurant{sortedRestaurants.length === 1 ? "" : "s"} · Click any card for live menu &amp; dish photography
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate("genie")}
                className="tg-btn-primary inline-flex self-start items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Ask Genie to pick
              </button>
            </div>

            <FoodCategory selectedCuisine={cuisineFilter} onSelect={setCuisineFilter} />

            <div className="flex flex-wrap items-center gap-2">
              {([
                ["rating", "Top Rated", Star],
                ["eta", "Fastest ETA", Flame],
                ["price", "Lowest Price", ArrowRight],
              ] as const).map(([key, label]) => {
                const active = sortMode === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSortMode(key)}
                    className="rounded-full border px-3.5 py-1.5 text-xs font-semibold transition"
                    style={{
                      backgroundColor: active ? "var(--primary)" : "var(--surface)",
                      borderColor: active ? "var(--primary)" : "var(--border)",
                      color: active ? "#FFFFFF" : "var(--text-secondary)",
                    }}
                  >
                    {label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setOnlyOpen((p) => !p)}
                className="rounded-full border px-3.5 py-1.5 text-xs font-semibold transition"
                style={{
                  backgroundColor: onlyOpen ? "var(--mint)" : "var(--surface)",
                  borderColor: onlyOpen ? "var(--mint)" : "var(--border)",
                  color: onlyOpen ? "#FFFFFF" : "var(--text-secondary)",
                }}
              >
                Open now
              </button>

              <button
                type="button"
                onClick={() => setSafeOnly((p) => !p)}
                className="rounded-full border px-3.5 py-1.5 text-xs font-semibold transition"
                style={{
                  backgroundColor: safeOnly ? "var(--mint)" : "var(--surface)",
                  borderColor: safeOnly ? "var(--mint)" : "var(--border)",
                  color: safeOnly ? "#FFFFFF" : "var(--text-secondary)",
                }}
              >
                Compatible with {profile.diet}
              </button>

              <button
                type="button"
                onClick={() => setMaxPriceBand((p) => (p === 1 ? null : 1))}
                className="rounded-full border px-3.5 py-1.5 text-xs font-semibold transition"
                style={{
                  backgroundColor: maxPriceBand === 1 ? "var(--amber-soft)" : "var(--surface)",
                  borderColor: maxPriceBand === 1 ? "var(--amber)" : "var(--border)",
                  color: maxPriceBand === 1 ? "var(--amber)" : "var(--text-secondary)",
                }}
              >
                Budget (₹)
              </button>

              <button
                type="button"
                onClick={() => setMinRating((p) => (p === 4.2 ? null : 4.2))}
                className="rounded-full border px-3.5 py-1.5 text-xs font-semibold transition"
                style={{
                  backgroundColor: minRating === 4.2 ? "var(--amber-soft)" : "var(--surface)",
                  borderColor: minRating === 4.2 ? "var(--amber)" : "var(--border)",
                  color: minRating === 4.2 ? "var(--amber)" : "var(--text-secondary)",
                }}
              >
                Rating 4.2+
              </button>

              <button
                type="button"
                onClick={() => setMaxEtaMinutes((p) => (p === 35 ? null : 35))}
                className="rounded-full border px-3.5 py-1.5 text-xs font-semibold transition"
                style={{
                  backgroundColor: maxEtaMinutes === 35 ? "var(--mint-soft)" : "var(--surface)",
                  borderColor: maxEtaMinutes === 35 ? "var(--mint)" : "var(--border)",
                  color: maxEtaMinutes === 35 ? "var(--mint-text)" : "var(--text-secondary)",
                }}
              >
                Under 35 min
              </button>

              <button
                type="button"
                onClick={() => setMaxBudget((p) => (p === 300 ? null : 300))}
                className="rounded-full border px-3.5 py-1.5 text-xs font-semibold transition"
                style={{
                  backgroundColor: maxBudget === 300 ? "var(--amber-soft)" : "var(--surface)",
                  borderColor: maxBudget === 300 ? "var(--amber)" : "var(--border)",
                  color: maxBudget === 300 ? "var(--amber)" : "var(--text-secondary)",
                }}
              >
                Dishes ≤ ₹300
              </button>

              {(cuisineFilter || onlyOpen || safeOnly || maxPriceBand || minRating || maxEtaMinutes || maxBudget) && (
                <button
                  type="button"
                  onClick={() => {
                    setCuisineFilter("");
                    setOnlyOpen(false);
                    setSafeOnly(false);
                    setMaxPriceBand(null);
                    setMinRating(null);
                    setMaxEtaMinutes(null);
                    setMaxBudget(null);
                  }}
                  className="text-xs font-bold underline ml-1"
                  style={{ color: "var(--primary)" }}
                >
                  Clear filters
                </button>
              )}
            </div>

            {restaurantsLoading ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                  <div key={i} className="h-64 rounded-2xl animate-pulse" style={{ backgroundColor: "var(--surface-muted)" }} />
                ))}
              </div>
            ) : sortedRestaurants.length === 0 ? (
              <div className="rounded-3xl border border-dashed p-12 text-center space-y-2" style={{ borderColor: "var(--border)" }}>
                <p className="text-sm font-bold">No matching restaurants in {selectedCity}</p>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Try clearing filters or ask Genie for safe alternatives.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {sortedRestaurants.map((r) => (
                  <RestaurantCard key={r.id} restaurant={r} onOpen={openRestaurant} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== SEARCH ==================== */}
        {view === "search" && (
          <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-5 pb-24 lg:pb-8">
            <h1 className="font-display text-2xl font-extrabold">
              Search restaurants &amp; dishes in {selectedCity}
            </h1>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <SearchBar
                value={searchQuery}
                onChange={setSearchQuery}
                autoFocus
                className="flex-1"
                placeholder="Try: dosa, biryani, paneer, R001, spicy, healthy…"
              />
              <button
                type="button"
                onClick={() => {
                  const q = searchQuery.trim();
                  navigate("genie");
                  if (q) setTimeout(() => handleSendMessage(q), 80);
                }}
                className="tg-btn-primary inline-flex items-center justify-center gap-1.5 rounded-2xl px-5 py-2.5 text-xs font-extrabold shrink-0"
              >
                <Sparkles className="h-4 w-4" />
                Ask Genie instead
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {sortedRestaurants.map((r) => (
                <RestaurantCard key={r.id} restaurant={r} onOpen={openRestaurant} />
              ))}
            </div>
          </div>
        )}

        {/* ==================== DEDICATED GENIE AI PAGE ==================== */}
        {view === "genie" && (
          <div className="grid xl:grid-cols-12">
            <div className="xl:col-span-9 min-w-0">
              <GenieChat
                mode="full"
                messages={messages}
                streaming={streaming}
                userCity={selectedCity}
                userDiet={profile.diet}
                userAllergens={profile.allergens}
                conversations={conversations}
                activeConversationId={activeConvId}
                onSend={handleSendMessage}
                onQuickAddDish={handleAddDish}
                onOpenRestaurant={openRestaurant}
                onNewChat={handleNewChat}
                onSelectConversation={handleSelectConversation}
                onDeleteConversation={handleDeleteConversation}
                onOpenSupportDraft={(draft) => {
                  setSupportDraft(draft);
                  navigate("support");
                }}
              />
            </div>
            <div className="hidden xl:block xl:col-span-3 h-[calc(100dvh-4rem)] border-l" style={{ borderColor: "var(--border)" }}>
              <CartContent
                cart={cart}
                preview={preview}
                busy={busyCart}
                onUpdateQty={handleUpdateQty}
                onClearCart={handleClearCart}
                onPreviewOrder={handlePreviewOrder}
                onPlaceOrder={handlePlaceOrder}
                onOpenRestaurant={openRestaurant}
                onGoToCheckout={() => navigate("checkout")}
                onAskGenieReviewCart={handleAskGenieReviewCart}
              />
            </div>
          </div>
        )}

        {/* ==================== RESTAURANT DETAILS ==================== */}
        {view === "restaurant" && (
          <div className="pb-24 lg:pb-8">
            <RestaurantDetails
              menu={menu}
              loading={menuLoading}
              error={menuError}
              cart={cart}
              busy={busyCart}
              onBack={() => navigate("explore")}
              onAddDish={handleAddDish}
              onUpdateQty={handleUpdateQty}
              onAskGenieAboutRestaurant={handleAskGenieAboutRestaurant}
              onAskGenieAboutDish={handleAskGenieAboutDish}
            />
          </div>
        )}

        {/* ==================== DEDICATED CART PAGE ==================== */}
        {view === "cart" && (
          <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6 pb-24 lg:pb-8">
            <div className="tg-card rounded-3xl overflow-hidden">
              <CartContent
                cart={cart}
                preview={preview}
                busy={busyCart}
                onUpdateQty={handleUpdateQty}
                onClearCart={handleClearCart}
                onPreviewOrder={handlePreviewOrder}
                onPlaceOrder={handlePlaceOrder}
                onOpenRestaurant={openRestaurant}
                onGoToCheckout={() => navigate("checkout")}
                onAskGenieReviewCart={handleAskGenieReviewCart}
              />
            </div>
          </div>
        )}

        {/* ==================== DEDICATED CHECKOUT PAGE ==================== */}
        {view === "checkout" && (
          <div className="pb-24 lg:pb-8">
            <CheckoutPage
              cart={cart}
              preview={preview}
              busy={busyCart}
              onBackToCart={() => navigate("cart")}
              onGeneratePreview={handlePreviewOrder}
              onConfirmOrder={handlePlaceOrder}
            />
          </div>
        )}

        {/* ==================== ORDER CONFIRMATION PAGE ==================== */}
        {view === "confirmation" && (
          <div className="pb-24 lg:pb-8">
            <OrderConfirmationPage
              order={lastConfirmedOrder}
              onTrackOrders={() => navigate("orders")}
              onOrderMore={() => navigate(entryMode === "genie" ? "genie" : "explore")}
              onNeedHelp={(oid) => {
                setSupportDraft({
                  order_id: oid,
                  issue_category: "OTHER",
                  request_type: "REFUND_INVESTIGATION",
                  description: "",
                });
                navigate("support");
              }}
            />
          </div>
        )}

        {/* ==================== ORDER TRACKER & HISTORY ==================== */}
        {view === "orders" && (
          <div className="pb-24 lg:pb-8">
            <OrderTracker
              token={token}
              orders={orders}
              loading={ordersLoading}
              onRefresh={handleRefreshOrders}
              onOrderUpdated={handleOrderUpdated}
              onCancel={handleCancelOrder}
              onNeedHelp={(oid) => {
                setSupportDraft({
                  order_id: oid,
                  issue_category: "MISSING_ITEMS",
                  request_type: "REFUND_INVESTIGATION",
                  description: "",
                });
                navigate("support");
              }}
              onStartOrdering={() => navigate(entryMode === "genie" ? "genie" : "explore")}
            />
          </div>
        )}

        {/* ==================== HELP & SUPPORT ==================== */}
        {view === "support" && (
          <div className="pb-24 lg:pb-8">
            <SupportPage
              token={token}
              orders={orders}
              initialDraft={supportDraft}
              onDraftConsumed={() => setSupportDraft(null)}
              onAskGenieSupport={() => {
                navigate("genie");
                setTimeout(() => {
                  handleSendMessage("I need help with my order");
                }, 80);
              }}
            />
          </div>
        )}

        {/* ==================== PROFILE & PREFERENCES ==================== */}
        {(view === "profile" || view === "preferences") && (
          <div className="pb-24 lg:pb-8">
            <ProfileView
              token={token}
              profile={profile}
              onUpdated={(updated) => {
                setProfile(updated);
                setSelectedCity(updated.city);
              }}
              onOpenSupport={() => navigate("support")}
              onLogout={handleLogout}
            />
          </div>
        )}

        {/* ==================== SETTINGS ==================== */}
        {view === "settings" && (
          <div className="pb-24 lg:pb-8">
            <SettingsPage
              theme={theme}
              entryMode={entryMode}
              onThemeChange={setTheme}
              onEntryModeChange={handleEntryModeChange}
              onOpenWelcome={() => navigate("welcome")}
              onLogout={handleLogout}
            />
          </div>
        )}
      </div>

      {view !== "genie" && <Footer onNavigate={(v) => navigate(v)} />}

      {/* Floating Ask Genie button across manual browsing views */}
      {view !== "genie" && view !== "welcome" && (
        <button
          type="button"
          onClick={() => navigate("genie")}
          aria-label="Ask Genie AI assistant"
          className="tg-btn-primary fixed bottom-20 right-4 z-30 lg:bottom-6 lg:right-6 inline-flex items-center gap-2 rounded-full px-4 py-3 text-xs font-extrabold shadow-lg"
        >
          <Sparkles className="h-4 w-4" />
          <span>Ask Genie</span>
        </button>
      )}

      <MobileNavigation
        view={view}
        cartCount={cartCount}
        orderCount={orders.length}
        onNavigate={(v) => navigate(v)}
        onOpenCart={() => setCartDrawerOpen(true)}
      />

      <CartDrawer
        open={cartDrawerOpen}
        onClose={() => setCartDrawerOpen(false)}
        cart={cart}
        preview={preview}
        busy={busyCart}
        onUpdateQty={handleUpdateQty}
        onClearCart={handleClearCart}
        onPreviewOrder={handlePreviewOrder}
        onPlaceOrder={handlePlaceOrder}
        onOpenRestaurant={(rid) => {
          setCartDrawerOpen(false);
          openRestaurant(rid);
        }}
        onGoToCheckout={() => {
          setCartDrawerOpen(false);
          navigate("checkout");
        }}
        onAskGenieReviewCart={handleAskGenieReviewCart}
      />

      {showAuthModal && (
        <AuthModal
          onAuthenticated={handleAuthenticated}
          onClose={() => setShowAuthModal(false)}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-xs font-bold text-white shadow-lg"
          style={{ backgroundColor: "#1A1715" }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
