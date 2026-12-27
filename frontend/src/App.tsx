import { useCallback, useEffect, useState } from "react";
import { Menu, ShoppingBag, X } from "lucide-react";
import { api, streamChat } from "./api/client";
import { AuthModal } from "./components/AuthModal";
import { CartPanel } from "./components/CartPanel";
import { ChatArea } from "./components/ChatArea";
import { OrdersDrawer } from "./components/OrdersDrawer";
import { ProfileModal } from "./components/ProfileModal";
import { Sidebar } from "./components/Sidebar";
import type {
  Cart,
  ChatMessage,
  ConversationSummary,
  Order,
  OrderPreview,
  ToolTraceEntry,
  UIPayload,
  UserProfile,
} from "./types";

const TOKEN_KEY = "twiggy_genie_token";

export function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [busyCart, setBusyCart] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showOrders, setShowOrders] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => setToast((cur) => (cur === text ? null : cur)), 3500);
  }, []);

  const refreshSidebarData = useCallback(async (tok: string) => {
    const [convs, crt, ords] = await Promise.all([
      api.listConversations(tok),
      api.getCart(tok),
      api.listOrders(tok),
    ]);
    setConversations(convs);
    setCart(crt);
    setOrders(ords);
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    api
      .getProfile(token)
      .then((prof) => {
        if (!active) return;
        setProfile(prof);
        return refreshSidebarData(token);
      })
      .catch(() => {
        if (!active) return;
        localStorage.removeItem(TOKEN_KEY);
        setToken(null);
        setProfile(null);
      });
    return () => {
      active = false;
    };
  }, [token, refreshSidebarData]);

  // Poll live order status periodically while orders drawer is open
  useEffect(() => {
    if (!token || !showOrders) return;
    const id = setInterval(() => {
      api.listOrders(token).then(setOrders).catch(() => {});
    }, 5000);
    return () => clearInterval(id);
  }, [token, showOrders]);

  const handleAuthenticated = (tok: string, user: UserProfile) => {
    localStorage.setItem(TOKEN_KEY, tok);
    setToken(tok);
    setProfile(user);
    setMessages([]);
    setActiveConvId(null);
    setPreview(null);
  };

  const handleLogout = () => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setProfile(null);
    setConversations([]);
    setMessages([]);
    setCart(null);
    setPreview(null);
    setOrders([]);
  };

  const handleSelectConversation = async (id: string) => {
    if (!token) return;
    const detail = await api.getConversation(token, id);
    setActiveConvId(detail.id);
    setMessages(detail.messages);
    setMobileNavOpen(false);
  };

  const handleNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setPreview(null);
    setMobileNavOpen(false);
  };

  const handleDeleteConversation = async (id: string) => {
    if (!token) return;
    await api.deleteConversation(token, id);
    if (activeConvId === id) handleNewChat();
    setConversations(await api.listConversations(token));
  };

  const handleSendMessage = async (text: string) => {
    if (!token || streaming) return;
    const userMsg: ChatMessage = {
      id: `local-u-${Date.now()}`,
      role: "user",
      content: text,
      tool_trace: [],
      ui_payload: {},
      created_at: new Date().toISOString(),
    };
    const tempAssistantId = `local-a-${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: tempAssistantId,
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
        onMeta: (data) => {
          setActiveConvId(data.conversation_id);
        },
        onToolStart: (data) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId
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
              if (m.id !== tempAssistantId) return m;
              const nextTrace = [...m.tool_trace];
              const idx = nextTrace.findIndex((t) => t.running && t.tool === data.tool);
              if (idx >= 0) nextTrace[idx] = doneEntry;
              else nextTrace.push(doneEntry);
              return { ...m, tool_trace: nextTrace };
            })
          );
        },
        onUiPayload: (data) => {
          const payload = data as UIPayload;
          if (payload.cart) setCart(payload.cart);
          if (payload.preview) setPreview(payload.preview);
          if (payload.order) {
            setPreview(null);
            notify(`Order ${payload.order.order_id}: ${payload.order.status}`);
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId
                ? { ...m, ui_payload: { ...m.ui_payload, ...payload } }
                : m
            )
          );
        },
        onToken: (chunk) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId ? { ...m, content: m.content + chunk } : m
            )
          );
        },
        onDone: (data) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === tempAssistantId
                ? {
                    ...m,
                    id: data.message_id,
                    content: data.reply,
                    streaming: false,
                  }
                : m
            )
          );
          setActiveConvId(data.conversation_id);
        },
      });
      await refreshSidebarData(token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to stream response";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempAssistantId
            ? { ...m, content: `Error: ${msg}`, streaming: false }
            : m
        )
      );
    } finally {
      setStreaming(false);
    }
  };

  const handleQuickAdd = async (dishId: string) => {
    if (!token) return;
    setBusyCart(true);
    try {
      const updated = await api.addToCart(token, dishId, 1, "add");
      setCart(updated);
      setPreview(null);
      notify("Added to cart");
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
      notify("Preview generated with single-use confirmation ID");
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
      await refreshSidebarData(token);
      setShowOrders(true);
      notify(`Order ${order.order_id} placed!`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Order placement failed");
    } finally {
      setBusyCart(false);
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

  if (!token || !profile) {
    return <AuthModal onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#FFFBF7]">
      {/* Desktop Sidebar */}
      <div className="hidden lg:flex h-full">
        <Sidebar
          profile={profile}
          conversations={conversations}
          activeConversationId={activeConvId}
          onNewChat={handleNewChat}
          onSelectConversation={handleSelectConversation}
          onDeleteConversation={handleDeleteConversation}
          onOpenProfile={() => setShowProfile(true)}
          onOpenOrders={() => setShowOrders(true)}
          onLogout={handleLogout}
          orderCount={orders.length}
        />
      </div>

      {/* Mobile Sidebar Overlay */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden bg-black/40">
          <div className="relative h-full">
            <Sidebar
              profile={profile}
              conversations={conversations}
              activeConversationId={activeConvId}
              onNewChat={handleNewChat}
              onSelectConversation={handleSelectConversation}
              onDeleteConversation={handleDeleteConversation}
              onOpenProfile={() => {
                setMobileNavOpen(false);
                setShowProfile(true);
              }}
              onOpenOrders={() => {
                setMobileNavOpen(false);
                setShowOrders(true);
              }}
              onLogout={handleLogout}
              orderCount={orders.length}
            />
            <button
              onClick={() => setMobileNavOpen(false)}
              className="absolute top-3 -right-11 rounded-full bg-white p-2 shadow"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex h-full min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <div className="flex items-center justify-between border-b border-stone-200 bg-white px-3 py-2 lg:hidden">
          <button
            onClick={() => setMobileNavOpen(true)}
            className="rounded-lg p-2 text-stone-700 hover:bg-stone-100"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-display text-sm font-extrabold">Twiggy Genie</span>
          <button
            onClick={() => setMobileCartOpen(true)}
            className="relative rounded-lg p-2 text-stone-700 hover:bg-stone-100"
          >
            <ShoppingBag className="h-5 w-5" />
            {cart && cart.item_count > 0 && (
              <span className="absolute top-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#F9571E] text-[9px] font-bold text-white">
                {cart.item_count}
              </span>
            )}
          </button>
        </div>

        <div className="flex-1 min-h-0">
          <ChatArea
            messages={messages}
            streaming={streaming}
            onSend={handleSendMessage}
            onQuickAddDish={handleQuickAdd}
            userCity={profile.city}
          />
        </div>
      </div>

      {/* Desktop Right Cart Panel */}
      <div className="hidden xl:flex h-full">
        <CartPanel
          cart={cart}
          preview={preview}
          busy={busyCart}
          onUpdateQty={handleUpdateQty}
          onClearCart={handleClearCart}
          onPreviewOrder={handlePreviewOrder}
          onPlaceOrder={handlePlaceOrder}
        />
      </div>

      {/* Mobile / Tablet Cart Overlay */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-40 flex justify-end xl:hidden bg-black/40">
          <div className="relative h-full">
            <CartPanel
              cart={cart}
              preview={preview}
              busy={busyCart}
              onUpdateQty={handleUpdateQty}
              onClearCart={handleClearCart}
              onPreviewOrder={handlePreviewOrder}
              onPlaceOrder={handlePlaceOrder}
            />
            <button
              onClick={() => setMobileCartOpen(false)}
              className="absolute top-3 -left-11 rounded-full bg-white p-2 shadow"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {showProfile && (
        <ProfileModal
          token={token}
          profile={profile}
          onUpdated={setProfile}
          onClose={() => setShowProfile(false)}
        />
      )}

      {showOrders && (
        <OrdersDrawer
          orders={orders}
          onRefresh={() => api.listOrders(token).then(setOrders)}
          onCancel={handleCancelOrder}
          onClose={() => setShowOrders(false)}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-stone-900 px-4 py-2 text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
export default App;
