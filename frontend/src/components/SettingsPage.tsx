import { useEffect, useState } from "react";
import { Compass, Image as ImageIcon, LogOut, RotateCcw, ShieldCheck, Sparkles } from "lucide-react";
import type { EntryMode, ThemeMode } from "../types";
import { ThemeSelector } from "./ThemeSelector";

interface SettingsPageProps {
  theme: ThemeMode;
  entryMode: EntryMode | null;
  onThemeChange: (mode: ThemeMode) => void;
  onEntryModeChange: (mode: EntryMode | null) => void;
  onOpenWelcome: () => void;
  onLogout: () => void;
}

interface AttributionData {
  source?: string;
  note?: string;
  dishes?: Record<string, { title?: string; artist?: string; license?: string; source_url?: string }>;
}

export function SettingsPage({
  theme,
  entryMode,
  onThemeChange,
  onEntryModeChange,
  onOpenWelcome,
  onLogout,
}: SettingsPageProps) {
  const [attr, setAttr] = useState<AttributionData | null>(null);
  const [showCredits, setShowCredits] = useState(false);

  useEffect(() => {
    if (!showCredits || attr) return;
    fetch("/images/ATTRIBUTION.json")
      .then((r) => (r.ok ? r.json() : null))
      .then(setAttr)
      .catch(() => {});
  }, [showCredits, attr]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 space-y-5">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
          Settings
        </h1>
        <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
          Appearance, default ordering mode, photo attribution, and session controls.
        </p>
      </div>

      {/* Appearance */}
      <section className="tg-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-extrabold">Color Theme</h2>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Choose Light, Dark, or follow your operating system preference.
          </p>
        </div>
        <ThemeSelector theme={theme} onChange={onThemeChange} />
      </section>

      {/* Default entry mode */}
      <section className="tg-card rounded-3xl p-5 space-y-3">
        <div>
          <h2 className="font-display text-sm font-extrabold">Default Starting Experience</h2>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Controls which mode opens automatically when you return to Twiggy Genie.
          </p>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-3 text-xs font-bold">
          <button
            type="button"
            onClick={() => onEntryModeChange("genie")}
            className="flex items-center justify-center gap-1.5 rounded-2xl border py-3 transition"
            style={{
              backgroundColor: entryMode === "genie" ? "var(--primary-soft)" : "var(--surface-muted)",
              borderColor: entryMode === "genie" ? "var(--primary)" : "var(--border)",
              color: entryMode === "genie" ? "var(--primary)" : "var(--text-secondary)",
            }}
          >
            <Sparkles className="h-4 w-4" />
            Order with Genie
          </button>
          <button
            type="button"
            onClick={() => onEntryModeChange("explore")}
            className="flex items-center justify-center gap-1.5 rounded-2xl border py-3 transition"
            style={{
              backgroundColor: entryMode === "explore" ? "var(--mint-soft)" : "var(--surface-muted)",
              borderColor: entryMode === "explore" ? "var(--mint)" : "var(--border)",
              color: entryMode === "explore" ? "var(--mint-text)" : "var(--text-secondary)",
            }}
          >
            <Compass className="h-4 w-4" />
            Explore Manually
          </button>
          <button
            type="button"
            onClick={() => {
              onEntryModeChange(null);
              onOpenWelcome();
            }}
            className="flex items-center justify-center gap-1.5 rounded-2xl border py-3 transition"
            style={{
              backgroundColor: entryMode === null ? "var(--primary-soft)" : "var(--surface-muted)",
              borderColor: "var(--border)",
              color: "var(--text-secondary)",
            }}
          >
            <RotateCcw className="h-4 w-4" />
            Ask Every Time
          </button>
        </div>
      </section>

      {/* Protocol & Photo Credits */}
      <section className="tg-card rounded-3xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold" style={{ color: "var(--mint-text)" }}>
          <ShieldCheck className="h-4 w-4" />
          Shared MCP Architecture
        </div>
        <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          Both manual browsing and Genie AI share the exact same authenticated account, database, cart, dietary/allergen guardrails, confirmation IDs, and 8 MCP tools at <code className="font-mono">/mcp</code>.
        </p>

        <button
          type="button"
          onClick={() => setShowCredits((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold"
          style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
        >
          <ImageIcon className="h-3.5 w-3.5" style={{ color: "var(--primary)" }} />
          {showCredits ? "Hide Photo Credits & Licenses" : "View Photo Credits & Licenses"}
        </button>

        {showCredits && (
          <div
            className="max-h-64 overflow-y-auto rounded-2xl border p-3 text-[11px] space-y-1.5"
            style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text-secondary)" }}
          >
            <p className="font-semibold" style={{ color: "var(--text)" }}>
              {attr?.source || "Loading attribution…"}
            </p>
            {attr?.note && <p>{attr.note}</p>}
            {attr?.dishes &&
              Object.entries(attr.dishes).map(([name, meta]) => (
                <div key={name} className="flex justify-between gap-2 border-t pt-1" style={{ borderColor: "var(--border-subtle)" }}>
                  <span className="font-semibold">{name}</span>
                  <span className="truncate text-right">{meta.artist} · {meta.license}</span>
                </div>
              ))}
          </div>
        )}
      </section>

      <section className="tg-card rounded-3xl p-5 flex items-center justify-between">
        <div>
          <h2 className="font-display text-sm font-extrabold">Session</h2>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Sign out and clear your local session token.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold"
          style={{ borderColor: "var(--danger)", color: "var(--danger)", backgroundColor: "var(--danger-soft)" }}
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </section>
    </div>
  );
}
