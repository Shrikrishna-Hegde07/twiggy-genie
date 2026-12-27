import { useState } from "react";
import { Flame, ShieldCheck, Sparkles } from "lucide-react";
import { api } from "../api/client";
import type { DietType, UserProfile } from "../types";

interface AuthModalProps {
  onAuthenticated: (token: string, user: UserProfile) => void;
}

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const DIETS: DietType[] = ["veg", "jain", "eggetarian", "nonveg"];
const ALLERGENS = ["peanut", "dairy", "gluten", "soy", "egg", "shellfish", "tree_nut"];

export function AuthModal({ onAuthenticated }: AuthModalProps) {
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

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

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
    <div className="flex min-h-screen items-center justify-center bg-[#FFFBF7] p-4">
      <div className="w-full max-w-md rounded-3xl border border-stone-200 bg-white p-7 shadow-xl shadow-stone-200/60">
        <div className="flex items-center gap-3 mb-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F9571E] to-[#E3410D] text-white shadow-md shadow-orange-200">
            <Flame className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-display text-xl font-extrabold text-stone-900">
              Twiggy Genie
            </h1>
            <p className="flex items-center gap-1 text-xs text-stone-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              AI Food Ordering over Authenticated MCP
            </p>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1 mb-5 text-xs font-semibold">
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
              className={`rounded-lg py-2 transition ${
                mode === key
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
          {mode === "register" && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">
                Full Name
              </label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-[#F9571E] focus:outline-none"
              />
            </div>
          )}

          {mode !== "eval" && (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-600">
                  Email
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-[#F9571E] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-600">
                  Password
                </label>
                <input
                  required
                  type="password"
                  minLength={mode === "register" ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-[#F9571E] focus:outline-none"
                />
              </div>
            </>
          )}

          {mode !== "login" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-600">
                    Diet Profile
                  </label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietType)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#F9571E] focus:outline-none"
                  >
                    {DIETS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-600">
                    City
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#F9571E] focus:outline-none"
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
                <label className="mb-1 block text-xs font-semibold text-stone-600">
                  Default Budget (₹)
                </label>
                <input
                  type="number"
                  min={50}
                  max={50000}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-[#F9571E] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-stone-600">
                  Restricted Allergens
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map((a) => {
                    const selected = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                          selected
                            ? "border-[#F9571E] bg-[#FFF4ED] text-[#E3410D]"
                            : "border-stone-200 bg-stone-50 text-stone-600 hover:border-stone-300"
                        }`}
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
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#F9571E] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#E3410D] disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {loading
              ? "Connecting…"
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
