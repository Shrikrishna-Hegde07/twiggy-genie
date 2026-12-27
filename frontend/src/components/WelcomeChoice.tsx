import { ArrowRight, Check, Compass, ShieldCheck, Sparkles } from "lucide-react";
import type { EntryMode } from "../types";

interface WelcomeChoiceProps {
  onSelect: (mode: EntryMode) => void;
  currentMode?: EntryMode | null;
}

const GENIE_FEATURES = [
  "Natural-language food search",
  "AI restaurant recommendations",
  "Dietary preference checks",
  "Allergen checks",
  "Budget-aware recommendations",
  "Dish substitutions",
  "Conversational ordering",
  "Cart preview and confirmation",
];

const MANUAL_FEATURES = [
  "Restaurant discovery",
  "Search",
  "Food categories",
  "Restaurant menus",
  "Dish photographs",
  "Manual cart management",
  "Standard checkout",
  "Order tracking",
];

export function WelcomeChoice({ onSelect, currentMode }: WelcomeChoiceProps) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-14 space-y-8">
      <div className="text-center space-y-3 max-w-2xl mx-auto">
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
          style={{ backgroundColor: "var(--mint-soft)", color: "var(--mint-text)" }}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          One account · One shared cart · Backend MCP guardrails
        </span>
        <h1
          className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight"
          style={{ color: "var(--text)" }}
        >
          What would you like to do today?
        </h1>
        <p className="text-sm sm:text-base" style={{ color: "var(--text-secondary)" }}>
          Your food, your way. Let Genie help or explore yourself.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {/* OPTION A: ORDER WITH GENIE */}
        <button
          type="button"
          onClick={() => onSelect("genie")}
          className="tg-card tg-card-interactive group flex flex-col justify-between rounded-3xl p-6 sm:p-7 text-left focus:outline-none focus-visible:ring-2"
          style={{
            borderColor: currentMode === "genie" ? "var(--primary)" : "var(--border)",
            ["--tw-ring-color" as string]: "var(--primary)",
          }}
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div
                className="flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-sm"
                style={{ backgroundColor: "var(--primary)" }}
              >
                <Sparkles className="h-6 w-6" />
              </div>
              <span
                className="rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider"
                style={{ backgroundColor: "var(--primary-soft)", color: "var(--primary)" }}
              >
                Option A · AI Assisted
              </span>
            </div>

            <div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold" style={{ color: "var(--text)" }}>
                Order with Genie
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                Tell Genie what you&apos;re craving. Get personalized recommendations and order with confidence.
              </p>
            </div>

            <ul className="grid gap-2 sm:grid-cols-2 text-xs" style={{ color: "var(--text-secondary)" }}>
              {GENIE_FEATURES.map((feat) => (
                <li key={feat} className="flex items-start gap-2">
                  <Check className="h-4 w-4 shrink-0 mt-0.5" style={{ color: "var(--primary)" }} />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          <div
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-extrabold text-white transition"
            style={{ backgroundColor: "var(--primary)" }}
          >
            <span>Start with Genie</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </div>
        </button>

        {/* OPTION B: EXPLORE MANUALLY */}
        <button
          type="button"
          onClick={() => onSelect("explore")}
          className="tg-card tg-card-interactive group flex flex-col justify-between rounded-3xl p-6 sm:p-7 text-left focus:outline-none focus-visible:ring-2"
          style={{
            borderColor: currentMode === "explore" ? "var(--mint)" : "var(--border)",
            ["--tw-ring-color" as string]: "var(--mint)",
          }}
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div
                className="flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-sm"
                style={{ backgroundColor: "var(--mint)" }}
              >
                <Compass className="h-6 w-6" />
              </div>
              <span
                className="rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider"
                style={{ backgroundColor: "var(--mint-soft)", color: "var(--mint-text)" }}
              >
                Option B · Browse Yourself
              </span>
            </div>

            <div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold" style={{ color: "var(--text)" }}>
                Explore Manually
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                Browse restaurants, explore menus and choose your favourite food yourself.
              </p>
            </div>

            <ul className="grid gap-2 sm:grid-cols-2 text-xs" style={{ color: "var(--text-secondary)" }}>
              {MANUAL_FEATURES.map((feat) => (
                <li key={feat} className="flex items-start gap-2">
                  <Check className="h-4 w-4 shrink-0 mt-0.5" style={{ color: "var(--mint)" }} />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          <div
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl border py-3 text-sm font-extrabold transition"
            style={{
              backgroundColor: "var(--mint-soft)",
              borderColor: "var(--mint)",
              color: "var(--mint-text)",
            }}
          >
            <span>Explore Restaurants</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </div>
        </button>
      </div>

      <p className="text-center text-xs" style={{ color: "var(--text-muted)" }}>
        We&apos;ll remember your preference on future visits. You can switch between Genie and manual browsing anytime from the header or Settings.
      </p>
    </div>
  );
}
