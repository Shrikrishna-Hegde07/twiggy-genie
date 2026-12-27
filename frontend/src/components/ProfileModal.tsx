import { useState } from "react";
import { MapPin, Trash2, X } from "lucide-react";
import { api } from "../api/client";
import type { DietType, UserProfile } from "../types";

interface ProfileModalProps {
  token: string;
  profile: UserProfile;
  onUpdated: (p: UserProfile) => void;
  onClose: () => void;
}

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const DIETS: DietType[] = ["veg", "jain", "eggetarian", "nonveg"];
const ALLERGENS = ["peanut", "dairy", "gluten", "soy", "egg", "shellfish", "tree_nut"];

export function ProfileModal({ token, profile, onUpdated, onClose }: ProfileModalProps) {
  const [diet, setDiet] = useState<DietType>(profile.diet);
  const [city, setCity] = useState(profile.city);
  const [budget, setBudget] = useState(profile.default_budget || 500);
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [addrLine, setAddrLine] = useState("");
  const [addrLabel, setAddrLabel] = useState("Home");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const toggleAllergen = (a: string) =>
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

  const saveProfile = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const updated = await api.updateProfile(token, {
        diet,
        city,
        default_budget: budget,
        allergens,
      });
      onUpdated(updated);
      setMsg("Profile saved.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const addAddr = async () => {
    if (!addrLine.trim()) return;
    setSaving(true);
    try {
      await api.addAddress(token, { label: addrLabel, line1: addrLine, city, is_default: true });
      const fresh = await api.getProfile(token);
      onUpdated(fresh);
      setAddrLine("");
      setMsg("Address saved (marked unverified — no geocoding claimed).");
    } finally {
      setSaving(false);
    }
  };

  const delAddr = async (id: string) => {
    await api.deleteAddress(token, id);
    const fresh = await api.getProfile(token);
    onUpdated(fresh);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3 mb-4">
          <h3 className="font-display text-base font-bold text-stone-900">
            Diet, Allergens & Delivery Addresses
          </h3>
          <button onClick={onClose} className="rounded-lg p-1 text-stone-400 hover:bg-stone-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">Diet</label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as DietType)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                {DIETS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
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
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-stone-600">Allergens</label>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGENS.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleAllergen(a)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                    allergens.includes(a)
                      ? "border-[#F9571E] bg-[#FFF4ED] text-[#E3410D]"
                      : "border-stone-200 bg-stone-50 text-stone-600"
                  }`}
                >
                  {a}
                </button>
              ))}
            </div>
          </div>

          <button
            disabled={saving}
            onClick={saveProfile}
            className="w-full rounded-xl bg-stone-900 py-2 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-50"
          >
            Save Preferences
          </button>

          <div className="border-t border-stone-100 pt-4 space-y-2">
            <p className="text-xs font-bold text-stone-800">Saved Addresses</p>
            {profile.addresses.length === 0 ? (
              <p className="text-xs text-stone-400">
                No address saved yet; ETA uses deterministic {profile.city} city-center fallback.
              </p>
            ) : (
              profile.addresses.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-xl border border-stone-200 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <MapPin className="h-3.5 w-3.5 text-stone-400 shrink-0" />
                    <div className="truncate">
                      <span className="font-semibold text-stone-900">{a.label}:</span> {a.line1} ({a.city})
                      <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">
                        {a.is_verified ? "verified" : "unverified"}
                      </span>
                    </div>
                  </div>
                  <button onClick={() => delAddr(a.id)} className="text-stone-400 hover:text-rose-600">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
            <div className="flex gap-2 pt-1">
              <input
                value={addrLabel}
                onChange={(e) => setAddrLabel(e.target.value)}
                placeholder="Label"
                className="w-24 rounded-xl border border-stone-300 px-2.5 py-1.5 text-xs"
              />
              <input
                value={addrLine}
                onChange={(e) => setAddrLine(e.target.value)}
                placeholder="Street address"
                className="flex-1 rounded-xl border border-stone-300 px-2.5 py-1.5 text-xs"
              />
              <button
                onClick={addAddr}
                disabled={saving || !addrLine.trim()}
                className="rounded-xl bg-[#F9571E] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
              >
                Add
              </button>
            </div>
          </div>

          {msg && <p className="text-xs font-medium text-emerald-700">{msg}</p>}
        </div>
      </div>
    </div>
  );
}
