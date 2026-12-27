import { ShieldCheck } from "lucide-react";
import type { AppView } from "../types";
import { BrandLogo } from "./BrandLogo";

interface FooterProps {
  onNavigate: (view: AppView) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer
      className="mt-12 border-t pb-24 lg:pb-10"
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--border)",
      }}
    >
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <BrandLogo />
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Your AI food ordering companion. Tell us what you crave — Genie finds it, checks diet, allergens &amp; budget over MCP, and waits for your approval.
            </p>
          </div>

          <div className="space-y-2.5 text-xs">
            <h4 className="font-display font-bold" style={{ color: "var(--text)" }}>
              Order
            </h4>
            <ul className="space-y-1.5" style={{ color: "var(--text-secondary)" }}>
              <li><button type="button" onClick={() => onNavigate("welcome")} className="hover:underline">Choose Mode (Genie / Manual)</button></li>
              <li><button type="button" onClick={() => onNavigate("explore")} className="hover:underline">Explore Restaurants</button></li>
              <li><button type="button" onClick={() => onNavigate("search")} className="hover:underline">Search Dishes</button></li>
              <li><button type="button" onClick={() => onNavigate("orders")} className="hover:underline">Track My Orders</button></li>
              <li><button type="button" onClick={() => onNavigate("support")} className="hover:underline">Help &amp; Support</button></li>
              <li><button type="button" onClick={() => onNavigate("settings")} className="hover:underline">Settings &amp; Photo Credits</button></li>
            </ul>
          </div>

          <div className="space-y-2.5 text-xs">
            <h4 className="font-display font-bold" style={{ color: "var(--text)" }}>
              Safety &amp; Protocol
            </h4>
            <ul className="space-y-1.5" style={{ color: "var(--text-secondary)" }}>
              <li className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--mint)" }} />
                Backend diet &amp; allergen guardrails
              </li>
              <li>Single-use SHA-256 confirmation IDs</li>
              <li>Official Streamable HTTP MCP (<code className="font-mono text-[10px]">/mcp</code>)</li>
              <li>Untrusted menu description isolation</li>
            </ul>
          </div>

          <div className="space-y-2.5 text-xs">
            <h4 className="font-display font-bold" style={{ color: "var(--text)" }}>
              Coverage
            </h4>
            <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              120 restaurants · 3,000 dishes across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai &amp; Pune.
            </p>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Cuisine photos are curated visuals (dataset records do not contain restaurant-uploaded photos).
            </p>
          </div>
        </div>

        <div
          className="mt-8 border-t pt-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px]"
          style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
        >
          <span>© {new Date().getFullYear()} Twiggy Genie · Original AI food-tech prototype</span>
          <span>Powered by FastAPI, PostgreSQL/SQLAlchemy &amp; MCP</span>
        </div>
      </div>
    </footer>
  );
}
