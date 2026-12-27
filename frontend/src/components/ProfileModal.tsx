import { useEffect, useState } from "react";
import { LifeBuoy, LogOut, MapPin, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { CITIES } from "../lib/media";
import type { DietType, UserProfile } from "../types";

interface ProfileViewProps {
  token: string;
  profile: UserProfile;
  onUpdated: (p: UserProfile) => void;
  onLogout: () => void;
  onOpenSupport?: () => void;
}

const DIETS: DietType[] = ["veg", "jain", "eggetarian", "nonveg"];
const ALLERGENS = ["peanut", "dairy", "gluten", "soy", "egg", "shellfish", "tree_nut"];

export function ProfileView({
  token,
  profile,
  onUpdated,
  onLogout,
  onOpenSupport,
}: ProfileViewProps) {
  const [fullName, setFullName] = useState(profile.full_name);
  const [diet, setDiet] = useState<DietType>(profile.diet);
  const [city, setCity] = useState(profile.city);
  const [budget, setBudget] = useState(profile.default_budget || 500);
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [addrLabel, setAddrLabel] = useState("Home");
  const [addrLine, setAddrLine] = useState("");
  const [addrArea, setAddrArea] = useState("");
  const [addrPincode, setAddrPincode] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Sync local form fields if profile changes externally (e.g. header city selector)
  useEffect(() => {
    setFullName(profile.full_name);
    setDiet(profile.diet);
    setCity(profile.city);
    setBudget(profile.default_budget || 500);
    setAllergens(profile.allergens);
  }, [profile]);

  const toggleAllergen = (a: string) =>
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

  const saveProfile = async () => {
    const cleanName = fullName.trim();
    if (cleanName.length < 2) {
      setMsg({ type: "err", text: "Please enter a full name (at least 2 characters)." });
      return;
    }
    if (!Number.isFinite(budget) || budget < 50) {
      setMsg({ type: "err", text: "Default budget must be at least ₹50." });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      const updated = await api.updateProfile(token, {
        full_name: cleanName,
        diet,
        city,
        default_budget: Math.round(budget),
        allergens,
      });
      onUpdated(updated);
      setMsg({
        type: "ok",
        text: "Profile & safety preferences saved and applied immediately to MCP guardrails.",
      });
    } catch (e) {
      setMsg({ type: "err", text: e instanceof Error ? e.message : "Failed to save preferences." });
    } finally {
      setSaving(false);
    }
  };

  const addAddr = async () => {
    if (!addrLine.trim()) return;
    setSaving(true);
    setMsg(null);
    try {
      await api.addAddress(token, {
        label: addrLabel.trim() || "Home",
        line1: addrLine.trim(),
        area: addrArea.trim() || undefined,
        city,
        pincode: addrPincode.trim() || undefined,
        is_default: true,
      });
      const fresh = await api.getProfile(token);
      onUpdated(fresh);
      setAddrLine("");
      setAddrArea("");
      setAddrPincode("");
      setMsg({
        type: "ok",
        text: "Address saved (honestly marked unverified — no geocoding claimed).",
      });
    } catch (e) {
      setMsg({ type: "err", text: e instanceof Error ? e.message : "Failed to add address." });
    } finally {
      setSaving(false);
    }
  };

  const delAddr = async (id: string) => {
    setSaving(true);
    setMsg(null);
    try {
      await api.deleteAddress(token, id);
      const fresh = await api.getProfile(token);
      onUpdated(fresh);
      setMsg({ type: "ok", text: "Address removed." });
    } catch (e) {
      setMsg({ type: "err", text: e instanceof Error ? e.message : "Failed to delete address." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight" style={{ color: "var(--text)" }}>
            Profile &amp; Safety Preferences
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
            {profile.full_name} · {profile.email}
            {profile.is_eval_user ? " · isolated eval user" : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenSupport && (
            <button
              type="button"
              onClick={onOpenSupport}
              className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold transition hover:opacity-80"
              style={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border)",
                color: "var(--primary)",
              }}
            >
              <LifeBuoy className="h-3.5 w-3.5" />
              Help &amp; Support
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold transition hover:opacity-80"
            style={{
              backgroundColor: "var(--surface)",
              borderColor: "var(--border)",
              color: "var(--danger)",
            }}
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>

      <div className="tg-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Full Name
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border px-3 py-2.5 text-sm"
              style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Email (account ID)
            </label>
            <input
              type="email"
              value={profile.email}
              disabled
              className="w-full rounded-xl border px-3 py-2.5 text-sm opacity-70 cursor-not-allowed"
              style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)", color: "var(--text-secondary)" }}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Dietary Profile
            </label>
            <select
              value={diet}
              onChange={(e) => setDiet(e.target.value as DietType)}
              className="w-full rounded-xl border px-3 py-2.5 text-sm"
              style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
            >
              {DIETS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Default City
            </label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rounded-xl border px-3 py-2.5 text-sm"
              style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Default Budget (₹)
            </label>
            <input
              type="number"
              min={50}
              max={100000}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="w-full rounded-xl border px-3 py-2.5 text-sm tabular-nums"
              style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
            />
          </div>
        </div>

        <div>
          <label className="mb-2 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
            Restricted Allergens (enforced strictly by backend guardrails)
          </label>
          <div className="flex flex-wrap gap-2">
            {ALLERGENS.map((a) => {
              const active = allergens.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleAllergen(a)}
                  className="rounded-full border px-3 py-1.5 text-xs font-semibold transition"
                  style={{
                    backgroundColor: active ? "var(--primary-soft)" : "var(--surface-muted)",
                    borderColor: active ? "var(--primary)" : "var(--border)",
                    color: active ? "var(--primary)" : "var(--text-secondary)",
                  }}
                >
                  {a}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={saveProfile}
          className="tg-btn-primary rounded-xl px-5 py-2.5 text-xs font-extrabold"
        >
          {saving ? "Saving…" : "Save Preferences"}
        </button>

        {msg && (
          <p
            role="status"
            className="text-xs font-semibold"
            style={{ color: msg.type === "ok" ? "var(--mint-text)" : "var(--danger)" }}
          >
            {msg.text}
          </p>
        )}
      </div>

      <div className="tg-card rounded-3xl p-5 sm:p-6 space-y-3">
        <h2 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
          Saved Delivery Addresses
        </h2>
        {profile.addresses.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            No saved address yet. ETA uses deterministic {profile.city} city-center fallback coordinates.
          </p>
        ) : (
          <div className="space-y-2">
            {profile.addresses.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
                style={{ borderColor: "var(--border)", backgroundColor: "var(--surface-muted)" }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="h-4 w-4 shrink-0" style={{ color: "var(--primary)" }} />
                  <span className="truncate" style={{ color: "var(--text)" }}>
                    <strong>{a.label}:</strong> {a.line1}
                    {a.area ? `, ${a.area}` : ""} ({a.city}
                    {a.pincode ? ` ${a.pincode}` : ""})
                  </span>
                  <span
                    className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                    style={{ backgroundColor: "var(--amber-soft)", color: "var(--amber)" }}
                  >
                    {a.is_verified ? "verified" : "unverified"}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => delAddr(a.id)}
                  aria-label="Delete address"
                  className="disabled:opacity-40"
                  style={{ color: "var(--danger)" }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid gap-2 pt-2 sm:grid-cols-12">
          <input
            value={addrLabel}
            onChange={(e) => setAddrLabel(e.target.value)}
            placeholder="Label (Home)"
            className="sm:col-span-3 rounded-xl border px-3 py-2 text-xs"
            style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
          />
          <input
            value={addrLine}
            onChange={(e) => setAddrLine(e.target.value)}
            placeholder="Street address"
            className="sm:col-span-9 rounded-xl border px-3 py-2 text-xs"
            style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
          />
          <input
            value={addrArea}
            onChange={(e) => setAddrArea(e.target.value)}
            placeholder="Area / Locality (optional)"
            className="sm:col-span-5 rounded-xl border px-3 py-2 text-xs"
            style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
          />
          <input
            value={addrPincode}
            onChange={(e) => setAddrPincode(e.target.value)}
            placeholder="Pincode (optional)"
            className="sm:col-span-3 rounded-xl border px-3 py-2 text-xs tabular-nums"
            style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
          />
          <button
            type="button"
            disabled={saving || !addrLine.trim()}
            onClick={addAddr}
            className="tg-btn-primary sm:col-span-4 rounded-xl px-4 py-2 text-xs font-bold"
          >
            Add Address
          </button>
        </div>
      </div>
    </div>
  );
}
