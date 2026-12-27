import { useState } from "react";
import { ShieldCheck, Sparkles, X } from "lucide-react";
import { api } from "../api/client";
import { CITIES } from "../lib/media";
import type { DietType, UserProfile } from "../types";
import { BrandLogo } from "./BrandLogo";

interface AuthModalProps {
  onAuthenticated: (token: string, user: UserProfile) => void;
  onClose?: () => void;
}

const DIETS: DietType[] = ["veg", "jain", "eggetarian", "nonveg"];
const ALLERGENS = ["peanut", "dairy", "gluten", "soy", "egg", "shellfish", "tree_nut"];

export function AuthModal({ onAuthenticated, onClose }: AuthModalProps) {
  const [mode, setMode] = useState<"eval" | "login" | "register">("eval");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [budget, setBudget] = useState(500);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const toggleAllergen = (a: string) =>
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "eval") {
        const res = await api.createEvalToken({ diet, allergens, city, budget });
        onAuthenticated(res.token, res.profile);
      } else if (mode === "login") {
        const res = await api.login(email, password);
        onAuthenticated(res.token, res.user);
      } else {
        const res = await api.register({
          email,
          password,
          full_name: fullName,
          diet,
          allergens,
          city,
          default_budget: budget,
        });
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div
        className="relative w-full max-w-md rounded-3xl border p-6 sm:p-7 shadow-2xl max-h-[92dvh] overflow-y-auto"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border)",
          color: "var(--text)",
        }}
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="absolute top-4 right-4 rounded-full p-1.5"
            style={{ color: "var(--text-muted)" }}
          >
            <X className="h-5 w-5" />
          </button>
        )}

        <div className="mb-5 space-y-1.5">
          <BrandLogo />
          <p className="flex items-center gap-1.5 pt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--mint)" }} />
            Tell us what you crave. Genie finds, checks &amp; previews it safely.
          </p>
        </div>

        <div
          className="mb-5 grid grid-cols-3 gap-1 rounded-xl p-1 text-xs font-bold"
          style={{ backgroundColor: "var(--surface-muted)" }}
        >
          {(
            [
              ["eval", "Quick Eval"],
              ["login", "Sign In"],
              ["register", "Register"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setMode(key);
                setError(null);
              }}
              className="rounded-lg py-2 transition"
              style={{
                backgroundColor: mode === key ? "var(--surface)" : "transparent",
                color: mode === key ? "var(--text)" : "var(--text-muted)",
                boxShadow: mode === key ? "var(--shadow-xs)" : "none",
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
          {mode === "register" && (
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                Full Name
              </label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full rounded-xl border px-3 py-2 text-sm focus:outline-none"
                style={{
                  backgroundColor: "var(--bg)",
                  borderColor: "var(--border)",
                  color: "var(--text)",
                }}
              />
            </div>
          )}

          {mode !== "eval" && (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                  Email
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border px-3 py-2 text-sm focus:outline-none"
                  style={{
                    backgroundColor: "var(--bg)",
                    borderColor: "var(--border)",
                    color: "var(--text)",
                  }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                  Password
                </label>
                <input
                  required
                  type="password"
                  minLength={mode === "register" ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border px-3 py-2 text-sm focus:outline-none"
                  style={{
                    backgroundColor: "var(--bg)",
                    borderColor: "var(--border)",
                    color: "var(--text)",
                  }}
                />
              </div>
            </>
          )}

          {mode !== "login" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Diet Profile
                  </label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietType)}
                    className="w-full rounded-xl border px-3 py-2 text-sm focus:outline-none"
                    style={{
                      backgroundColor: "var(--bg)",
                      borderColor: "var(--border)",
                      color: "var(--text)",
                    }}
                  >
                    {DIETS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                    City
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2 text-sm focus:outline-none"
                    style={{
                      backgroundColor: "var(--bg)",
                      borderColor: "var(--border)",
                      color: "var(--text)",
                    }}
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                  Default Budget (₹)
                </label>
                <input
                  type="number"
                  min={50}
                  max={50000}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="w-full rounded-xl border px-3 py-2 text-sm tabular-nums focus:outline-none"
                  style={{
                    backgroundColor: "var(--bg)",
                    borderColor: "var(--border)",
                    color: "var(--text)",
                  }}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                  Allergens to Block
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map((a) => {
                    const selected = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className="rounded-full border px-2.5 py-1 text-[11px] font-semibold transition"
                        style={{
                          backgroundColor: selected ? "var(--primary-soft)" : "var(--surface-muted)",
                          borderColor: selected ? "var(--primary)" : "var(--border)",
                          color: selected ? "var(--primary)" : "var(--text-secondary)",
                        }}
                      >
                        {a}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {error && (
            <div
              className="rounded-xl border px-3 py-2 text-xs font-medium"
              style={{
                backgroundColor: "var(--danger-soft)",
                borderColor: "var(--danger)",
                color: "var(--danger)",
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="tg-btn-primary flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-extrabold"
          >
            <Sparkles className="h-4 w-4" />
            {loading
              ? "Starting session…"
              : mode === "eval"
              ? "Launch Fresh Eval Session"
              : mode === "login"
              ? "Sign In"
              : "Create Account"}
          </button>
        </form>
      </div>
    </div>
  );
}
