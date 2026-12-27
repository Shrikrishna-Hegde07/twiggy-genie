import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Clock,
  Flame,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import type { ChatMessage, Dish, RestaurantSummary } from "../types";
import { ToolTrace } from "./ToolTrace";

interface ChatAreaProps {
  messages: ChatMessage[];
  streaming: boolean;
  onSend: (text: string) => void;
  onQuickAddDish: (dishId: string) => void;
  userCity: string;
}

const SAMPLE_PROMPTS = [
  "Order something spicy under ₹300 that arrives in 30 minutes, no peanuts",
  "Get me paneer biryani",
  "Make it two",
  "Actually swap the paneer for something less spicy",
  "Order 10 paneer biryanis for the office",
  "Something nice",
];

function renderSimpleMarkdown(text: string) {
  const lines = text.split("\n");
  return lines.map((line, i) => {
    // Table lines rendered nicely in monospace row
    if (line.startsWith("|")) {
      if (line.includes("---")) return null;
      const cells = line
        .split("|")
        .map((c) => c.trim())
        .filter(Boolean);
      return (
        <div
          key={i}
          className="grid grid-cols-4 gap-2 border-b border-stone-100 py-1 text-[11px] font-medium text-stone-700"
        >
          {cells.slice(0, 4).map((cell, ci) => (
            <span key={ci} className={ci === 0 ? "col-span-2 truncate" : "text-right"}>
              {cell.replace(/`/g, "")}
            </span>
          ))}
        </div>
      );
    }
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return (
      <p key={i} className={line.trim() === "" ? "h-2" : "leading-relaxed"}>
        {parts.map((part, pi) => {
          if (part.startsWith("**") && part.endsWith("**")) {
            return (
              <strong key={pi} className="font-semibold text-stone-950">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith("`") && part.endsWith("`")) {
            return (
              <code
                key={pi}
                className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] text-stone-800"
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

function RestaurantCard({ r }: { r: RestaurantSummary }) {
  return (
    <div className="rounded-xl border border-stone-200/90 bg-white p-3 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-stone-900">{r.name}</p>
          <p className="text-[11px] text-stone-500">
            {r.cuisine} · {r.city} · {"₹".repeat(r.price_band)}
          </p>
        </div>
        <span className="flex items-center gap-0.5 rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white shrink-0">
          <Star className="h-2.5 w-2.5 fill-current" />
          {r.rating}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-2 text-[11px] text-stone-600">
        {r.eta && (
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3 text-[#E3410D]" />
            {r.eta.total_eta_minutes} min
          </span>
        )}
        <span className={r.is_open ? "text-emerald-700 font-medium" : "text-rose-600 font-medium"}>
          {r.is_open ? "Open" : "Closed"}
        </span>
      </div>
      {r.injection_detected && (
        <div className="mt-2 flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-1 text-[10px] font-medium text-amber-800">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          Untrusted description instruction ignored
        </div>
      )}
    </div>
  );
}

function DishCard({
  d,
  onAdd,
}: {
  d: Dish;
  onAdd: (id: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-stone-200/90 bg-white px-3 py-2.5 shadow-xs">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              d.veg_type === "veg"
                ? "bg-emerald-600"
                : d.veg_type === "egg"
                ? "bg-amber-500"
                : "bg-rose-600"
            }`}
          />
          <p className="truncate text-xs font-semibold text-stone-900">{d.name}</p>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-stone-500">
          <span className="font-bold text-stone-800">₹{d.price}</span>
          <span>· spice {d.spice_level}/5</span>
          <span>· {d.prep_minutes}m prep</span>
          {d.jain_friendly && (
            <span className="rounded bg-lime-100 px-1.5 py-0.5 font-semibold text-lime-800">
              Jain
            </span>
          )}
          {d.allergens && d.allergens.length > 0 && (
            <span className="rounded bg-orange-50 px-1.5 py-0.5 text-orange-700">
              {d.allergens.join(", ")}
            </span>
          )}
        </div>
      </div>
      <button
        disabled={!d.diet_compatible || !d.allergen_safe || !d.is_available}
        onClick={() => onAdd(d.id)}
        className="flex items-center gap-1 rounded-lg bg-[#FFF4ED] px-2.5 py-1.5 text-[11px] font-bold text-[#E3410D] transition hover:bg-[#F9571E] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
      >
        <Plus className="h-3 w-3" />
        Add
      </button>
    </div>
  );
}

export function ChatArea({
  messages,
  streaming,
  onSend,
  onQuickAddDish,
  userCity,
}: ChatAreaProps) {
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || streaming) return;
    setInput("");
    onSend(trimmed);
  };

  return (
    <main className="flex h-full min-w-0 flex-1 flex-col bg-[#FFFBF7]">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-stone-200/70 bg-white/80 px-6 py-3.5 backdrop-blur">
        <div>
          <h2 className="font-display text-sm font-bold text-stone-900">
            Genie Ordering Assistant
          </h2>
          <p className="text-[11px] text-stone-500">
            All searches, safety checks, and orders execute over MCP (`/mcp`)
          </p>
        </div>
        <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" />
          Guardrails Active
        </span>
      </header>

      {/* Messages / Welcome */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        {messages.length === 0 ? (
          <div className="mx-auto max-w-2xl pt-8 sm:pt-14 text-center">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F9571E] to-[#E3410D] text-white shadow-lg shadow-orange-200/80">
              <Sparkles className="h-7 w-7" />
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-900">
              What are you craving in {userCity}?
            </h1>
            <p className="mx-auto mt-2.5 max-w-md text-sm text-stone-500">
              I check your dietary rules, allergens, restaurant status, delivery ETA, and budget through backend MCP guardrails before every order.
            </p>
            <div className="mt-7 grid gap-2.5 sm:grid-cols-2 text-left">
              {SAMPLE_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => onSend(p)}
                  className="group rounded-xl border border-stone-200/90 bg-white p-3.5 text-xs font-medium text-stone-700 shadow-xs transition hover:border-[#F9571E]/50 hover:bg-[#FFF4ED]/60 hover:text-stone-950"
                >
                  <Flame className="inline h-3.5 w-3.5 mr-1.5 text-[#F9571E] opacity-80" />
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-5">
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[90%] sm:max-w-[82%] ${
                      isUser
                        ? "rounded-2xl rounded-br-md bg-stone-900 px-4 py-2.5 text-sm text-white shadow-xs"
                        : "w-full"
                    }`}
                  >
                    {!isUser && msg.tool_trace && msg.tool_trace.length > 0 && (
                      <ToolTrace trace={msg.tool_trace} />
                    )}

                    {isUser ? (
                      <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    ) : (
                      <div className="rounded-2xl rounded-tl-md border border-stone-200/80 bg-white px-4 py-3 text-sm text-stone-800 shadow-xs space-y-1">
                        {msg.content ? (
                          renderSimpleMarkdown(msg.content)
                        ) : (
                          <span className="text-xs text-stone-400">Thinking…</span>
                        )}
                        {msg.streaming && (
                          <span className="inline-block h-3.5 w-1.5 animate-pulse bg-[#F9571E] ml-0.5 align-middle" />
                        )}
                      </div>
                    )}

                    {/* Restaurant Recommendation Cards */}
                    {!isUser &&
                      msg.ui_payload?.restaurants &&
                      msg.ui_payload.restaurants.length > 0 && (
                        <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                          {msg.ui_payload.restaurants.slice(0, 4).map((r) => (
                            <RestaurantCard key={r.id} r={r} />
                          ))}
                        </div>
                      )}

                    {/* Dish Cards */}
                    {!isUser &&
                      msg.ui_payload?.dishes &&
                      msg.ui_payload.dishes.length > 0 && (
                        <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                          {msg.ui_payload.dishes.slice(0, 4).map((d) => (
                            <DishCard key={d.id} d={d} onAdd={onQuickAddDish} />
                          ))}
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

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-stone-200/80 bg-white px-4 sm:px-6 py-3.5"
      >
        <div className="mx-auto flex max-w-3xl items-center gap-2.5 rounded-2xl border border-stone-300/90 bg-[#FFFBF7] px-3 py-2 focus-within:border-[#F9571E] focus-within:ring-2 focus-within:ring-[#F9571E]/15 transition">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={streaming}
            placeholder="Ask Genie to find dishes, swap items, modify quantity, or track orders…"
            className="flex-1 bg-transparent text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            aria-label="Send message"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F9571E] text-white transition hover:bg-[#E3410D] disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </main>
  );
}
