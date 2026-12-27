import { useEffect, useRef, useState } from "react";
import {
  Clock,
  Flame,
  LifeBuoy,
  MessageSquarePlus,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { getDishImage, getRestaurantImage } from "../lib/media";
import type {
  ChatMessage,
  ConversationSummary,
  Dish,
  RestaurantSummary,
  SupportDraft,
} from "../types";
import { SmartFoodImage } from "./SmartFoodImage";
import { ToolTrace } from "./ToolTrace";

interface GenieChatProps {
  messages: ChatMessage[];
  streaming: boolean;
  userCity: string;
  userDiet?: string;
  userAllergens?: string[];
  conversations?: ConversationSummary[];
  activeConversationId?: string | null;
  mode?: "embedded" | "full";
  onSend: (text: string) => void;
  onQuickAddDish: (dishId: string) => void;
  onOpenRestaurant: (restaurantId: string) => void;
  onNewChat?: () => void;
  onSelectConversation?: (id: string) => void;
  onDeleteConversation?: (id: string) => void;
  onOpenSupportDraft?: (draft: SupportDraft) => void;
}

const SUGGESTED_PROMPTS = [
  "Find spicy vegetarian food under ₹300 that arrives in 30 minutes, no peanuts",
  "Show Jain-friendly food",
  "Find something without peanuts",
  "Order something that arrives in 30 minutes",
  "Get me paneer biryani",
  "Make it two",
  "Replace this dish with something less spicy",
  "Order 10 paneer biryanis for the office",
];

function renderMarkdown(text: string) {
  return text.split("\n").map((line, i) => {
    if (line.startsWith("|")) {
      if (line.includes("---")) return null;
      const cells = line
        .split("|")
        .map((c) => c.trim())
        .filter(Boolean);
      return (
        <div
          key={i}
          className="grid grid-cols-5 gap-2 border-b py-1 text-[11px] font-medium tabular-nums"
          style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
        >
          {cells.slice(0, 4).map((cell, ci) => (
            <span key={ci} className={ci === 0 ? "col-span-2 truncate" : "text-right"}>
              {cell.replace(/`/g, "")}
            </span>
          ))}
        </div>
      );
    }
    const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
    return (
      <p key={i} className={line.trim() === "" ? "h-1.5" : "leading-relaxed"}>
        {parts.map((part, pi) => {
          if (part.startsWith("**") && part.endsWith("**")) {
            const inner = part.slice(2, -2);
            if (inner.startsWith("`") && inner.endsWith("`") && inner.length > 2) {
              return (
                <code
                  key={pi}
                  className="rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold"
                  style={{
                    backgroundColor: "var(--surface-muted)",
                    color: "var(--text)",
                  }}
                >
                  {inner.slice(1, -1)}
                </code>
              );
            }
            return (
              <strong key={pi} className="font-bold" style={{ color: "var(--text)" }}>
                {inner}
              </strong>
            );
          }
          if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
            return (
              <em key={pi} className="italic font-medium" style={{ color: "var(--text-secondary)" }}>
                {part.slice(1, -1)}
              </em>
            );
          }
          if (part.startsWith("`") && part.endsWith("`")) {
            return (
              <code
                key={pi}
                className="rounded-md px-1.5 py-0.5 font-mono text-[11px]"
                style={{
                  backgroundColor: "var(--surface-muted)",
                  color: "var(--text)",
                }}
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          return <span key={pi}>{part}</span>;
        })}
      </p>
    );
  });
}

function MiniRestaurantCard({
  r,
  onOpen,
}: {
  r: RestaurantSummary;
  onOpen: (id: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(r.id)}
      className="tg-card tg-card-interactive group flex items-center gap-3 rounded-2xl p-2.5 text-left w-full"
    >
      <SmartFoodImage
        src={getRestaurantImage(r.cuisine, r.image_url)}
        alt={r.name}
        aspectClass="aspect-square"
        fallbackLabel={r.name}
        className="h-14 w-14 shrink-0 rounded-xl"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-xs font-bold" style={{ color: "var(--text)" }}>
            {r.name}
          </p>
          <span
            className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white shrink-0 tabular-nums"
            style={{ backgroundColor: "var(--mint)" }}
          >
            <Star className="h-2.5 w-2.5 fill-current" />
            {r.rating.toFixed(1)}
          </span>
        </div>
        <p className="truncate text-[11px]" style={{ color: "var(--text-secondary)" }}>
          {r.cuisine} · {r.city}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] tabular-nums">
          {r.eta && (
            <span className="inline-flex items-center gap-0.5 font-semibold" style={{ color: "var(--primary)" }}>
              <Clock className="h-3 w-3" />
              {r.eta.total_eta_minutes}m
            </span>
          )}
          <span style={{ color: r.is_open ? "var(--mint-text)" : "var(--danger)" }}>
            {r.is_open ? "Open" : "Closed"}
          </span>
          {r.injection_detected && (
            <span className="inline-flex items-center gap-0.5 font-semibold" style={{ color: "var(--amber)" }}>
              <ShieldAlert className="h-3 w-3" />
              guarded
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

function MiniDishCard({
  d,
  onAdd,
}: {
  d: Dish;
  onAdd: (id: string) => void;
}) {
  const blocked = !d.diet_compatible || !d.allergen_safe || !d.is_available;
  return (
    <div className="tg-card flex items-center gap-2.5 rounded-2xl p-2.5">
      <SmartFoodImage
        src={getDishImage(d.name, "", d.image_url)}
        alt={d.name}
        aspectClass="aspect-square"
        fallbackLabel={d.name}
        className="h-14 w-14 shrink-0 rounded-xl"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 rounded-full shrink-0"
            style={{
              backgroundColor:
                d.veg_type === "veg"
                  ? "#169E74"
                  : d.veg_type === "egg"
                  ? "#D97706"
                  : "#DC2626",
            }}
          />
          <p className="truncate text-xs font-bold" style={{ color: "var(--text)" }}>
            {d.name}
          </p>
        </div>
        <p className="mt-0.5 text-[11px] tabular-nums" style={{ color: "var(--text-secondary)" }}>
          <strong>₹{d.price}</strong> · {d.prep_minutes}m ·{" "}
          <span className="inline-flex items-center gap-0.5">
            <Flame className="h-2.5 w-2.5" style={{ color: "var(--amber)" }} />
            {d.spice_level}/5
          </span>
          {d.jain_friendly ? " · Jain" : ""}
        </p>
      </div>
      <button
        type="button"
        disabled={blocked}
        onClick={() => onAdd(d.id)}
        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold transition disabled:opacity-40"
        style={{
          backgroundColor: "var(--primary-soft)",
          borderColor: "var(--primary)",
          color: "var(--primary)",
        }}
      >
        <Plus className="h-3 w-3" />
        Add
      </button>
    </div>
  );
}

export function GenieChat({
  messages,
  streaming,
  userCity,
  userDiet,
  userAllergens = [],
  conversations = [],
  activeConversationId = null,
  mode = "full",
  onSend,
  onQuickAddDish,
  onOpenRestaurant,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onOpenSupportDraft,
}: GenieChatProps) {
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messages.length > 0) {
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [messages, streaming]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || streaming) return;
    setInput("");
    onSend(trimmed);
  };

  const isFull = mode === "full";

  return (
    <div
      className={`flex min-w-0 overflow-hidden ${
        isFull
          ? "h-[calc(100dvh-4rem-56px)] lg:h-[calc(100dvh-4rem)]"
          : "rounded-3xl border shadow-sm min-h-[430px] max-h-[680px]"
      }`}
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--border)",
        boxShadow: isFull ? "none" : "var(--shadow-sm)",
      }}
    >
      {/* Conversation History rail (full Genie page, desktop) */}
      {isFull && onNewChat && (
        <aside
          className="hidden md:flex w-60 shrink-0 flex-col border-r"
          style={{
            backgroundColor: "var(--surface-cream)",
            borderColor: "var(--border)",
          }}
        >
          <div className="p-3">
            <button
              type="button"
              onClick={onNewChat}
              className="tg-btn-primary flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold"
            >
              <MessageSquarePlus className="h-4 w-4" />
              New Chat
            </button>
          </div>
          <div className="px-3.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Recent Chats
          </div>
          <div className="flex-1 overflow-y-auto px-2 space-y-0.5 pb-4">
            {conversations.length === 0 ? (
              <p className="px-2 py-4 text-[11px]" style={{ color: "var(--text-muted)" }}>
                No conversations yet.
              </p>
            ) : (
              conversations.map((c) => {
                const active = c.id === activeConversationId;
                return (
                  <div
                    key={c.id}
                    onClick={() => onSelectConversation?.(c.id)}
                    className="group flex cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-xs transition"
                    style={{
                      backgroundColor: active ? "var(--surface)" : "transparent",
                      color: active ? "var(--text)" : "var(--text-secondary)",
                      fontWeight: active ? 700 : 500,
                      boxShadow: active ? "var(--shadow-xs)" : "none",
                    }}
                  >
                    <span className="truncate pr-1.5">{c.title}</span>
                    <button
                      type="button"
                      aria-label="Delete conversation"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteConversation?.(c.id);
                      }}
                      className="rounded p-1 opacity-0 transition group-hover:opacity-100 hover:opacity-80"
                      style={{ color: "var(--danger)" }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Main Chat Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Status Strip */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
          style={{
            backgroundColor: "var(--surface-cream)",
            borderColor: "var(--border)",
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="flex h-7 w-7 items-center justify-center rounded-lg text-white shrink-0"
              style={{ backgroundColor: "var(--primary)" }}
            >
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-extrabold truncate" style={{ color: "var(--text)" }}>
                Genie AI Concierge · {userCity}
              </p>
              <p className="text-[10px] truncate" style={{ color: "var(--text-secondary)" }}>
                Uses all 8 authenticated MCP tools · Never auto-places orders
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {userDiet && (
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase"
                style={{ backgroundColor: "var(--mint-soft)", color: "var(--mint-text)" }}
              >
                {userDiet}
              </span>
            )}
            {userAllergens.map((a) => (
              <span
                key={a}
                className="hidden sm:inline rounded-full px-2 py-0.5 text-[10px] font-semibold"
                style={{ backgroundColor: "var(--amber-soft)", color: "var(--amber)" }}
              >
                no {a}
              </span>
            ))}
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
              style={{ backgroundColor: "var(--mint-soft)", color: "var(--mint-text)" }}
            >
              <ShieldCheck className="h-3 w-3" />
              MCP Live
            </span>
          </div>
        </div>

        {/* Messages */}
        <div
          className="flex-1 overflow-y-auto px-3.5 py-4 sm:px-5 space-y-4"
          style={{ backgroundColor: "var(--bg)" }}
        >
          {messages.length === 0 ? (
            <div className="mx-auto max-w-2xl py-3 sm:py-6 space-y-4">
              <div className="text-center space-y-1.5">
                <p className="font-display text-base sm:text-lg font-extrabold" style={{ color: "var(--text)" }}>
                  Describe what you're craving — I'll handle the search, safety checks &amp; cart
                </p>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Try a natural-language request below, ask to edit quantities, or swap a dish.
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {SUGGESTED_PROMPTS.slice(0, isFull ? 8 : 6).map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => onSend(prompt)}
                    className="tg-card tg-card-interactive rounded-xl px-3.5 py-2.5 text-left text-xs font-medium leading-snug"
                    style={{ color: "var(--text)" }}
                  >
                    <Sparkles className="inline h-3.5 w-3.5 mr-1.5 shrink-0" style={{ color: "var(--primary)" }} />
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-4">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={
                        isUser
                          ? "max-w-[88%] sm:max-w-[78%] rounded-2xl rounded-br-md px-4 py-2.5 text-sm text-white shadow-xs"
                          : "w-full max-w-full sm:max-w-[92%]"
                      }
                      style={isUser ? { backgroundColor: "var(--primary)" } : undefined}
                    >
                      {!isUser && msg.tool_trace && msg.tool_trace.length > 0 && (
                        <ToolTrace trace={msg.tool_trace} />
                      )}

                      {isUser ? (
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                      ) : (
                        <div
                          className="tg-card rounded-2xl rounded-tl-md px-4 py-3 text-sm space-y-1"
                          style={{ color: "var(--text)" }}
                        >
                          {msg.content ? (
                            renderMarkdown(msg.content)
                          ) : (
                            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                              Searching menus and validating safety constraints…
                            </span>
                          )}
                          {msg.streaming && (
                            <span
                              className="inline-block h-3.5 w-1.5 animate-pulse ml-0.5 align-middle"
                              style={{ backgroundColor: "var(--primary)" }}
                            />
                          )}
                        </div>
                      )}

                      {!isUser &&
                        msg.ui_payload?.restaurants &&
                        msg.ui_payload.restaurants.length > 0 && (
                          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                            {msg.ui_payload.restaurants.slice(0, 4).map((r) => (
                              <MiniRestaurantCard key={r.id} r={r} onOpen={onOpenRestaurant} />
                            ))}
                          </div>
                        )}

                      {!isUser &&
                        msg.ui_payload?.dishes &&
                        msg.ui_payload.dishes.length > 0 && (
                          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                            {msg.ui_payload.dishes.slice(0, 4).map((d) => (
                              <MiniDishCard key={d.id} d={d} onAdd={onQuickAddDish} />
                            ))}
                          </div>
                        )}

                      {!isUser &&
                        msg.ui_payload?.support_draft &&
                        onOpenSupportDraft && (
                          <div
                            className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-3"
                            style={{
                              backgroundColor: "var(--surface-cream)",
                              borderColor: "var(--border)",
                            }}
                          >
                            <div className="min-w-0 text-xs">
                              <p className="font-bold flex items-center gap-1.5" style={{ color: "var(--text)" }}>
                                <LifeBuoy className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--primary)" }} />
                                Draft Support Request Ready
                              </p>
                              <p className="mt-0.5 text-[11px]" style={{ color: "var(--text-secondary)" }}>
                                {msg.ui_payload.support_draft.issue_category.replace(/_/g, " ")}
                                {msg.ui_payload.support_draft.order_id
                                  ? ` · Order ${msg.ui_payload.support_draft.order_id}`
                                  : ""}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onOpenSupportDraft(msg.ui_payload!.support_draft!)}
                              className="tg-btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[11px] font-bold"
                            >
                              <LifeBuoy className="h-3.5 w-3.5" />
                              Open Support Form
                            </button>
                          </div>
                        )}
                    </div>
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>
          )}
        </div>

        {/* Keyboard-aware Composer */}
        <form
          onSubmit={submit}
          className="border-t p-3 sm:px-4"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
          }}
        >
          <div
            className="mx-auto flex max-w-3xl items-center gap-2 rounded-2xl border px-3.5 py-2 transition focus-within:ring-2"
            style={{
              backgroundColor: "var(--bg)",
              borderColor: "var(--border)",
              ["--tw-ring-color" as string]: "var(--primary-ring)",
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={streaming}
              placeholder="Tell Genie what you crave… (e.g. spicy veg under ₹300, no peanuts)"
              className="flex-1 bg-transparent text-sm focus:outline-none disabled:opacity-60 min-w-0"
              style={{ color: "var(--text)" }}
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              aria-label="Send message to Genie"
              className="tg-btn-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
