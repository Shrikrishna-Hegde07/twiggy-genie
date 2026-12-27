import {
  Flame,
  History,
  LogOut,
  MessageSquarePlus,
  ShieldCheck,
  Trash2,
  User,
} from "lucide-react";
import type { ConversationSummary, UserProfile } from "../types";

interface SidebarProps {
  profile: UserProfile | null;
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onOpenProfile: () => void;
  onOpenOrders: () => void;
  onLogout: () => void;
  orderCount: number;
}

const DIET_BADGE: Record<string, string> = {
  veg: "bg-emerald-50 text-emerald-700 border-emerald-200",
  jain: "bg-lime-50 text-lime-700 border-lime-200",
  eggetarian: "bg-amber-50 text-amber-700 border-amber-200",
  nonveg: "bg-rose-50 text-rose-700 border-rose-200",
};

export function Sidebar({
  profile,
  conversations,
  activeConversationId,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onOpenProfile,
  onOpenOrders,
  onLogout,
  orderCount,
}: SidebarProps) {
  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-stone-200/80 bg-[#FAF5EE]">
      {/* Brand */}
      <div className="flex items-center gap-2.5 border-b border-stone-200/70 px-4 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#F9571E] to-[#E3410D] text-white shadow-sm shadow-orange-200">
          <Flame className="h-5 w-5" />
        </div>
        <div>
          <h1 className="font-display text-base font-extrabold tracking-tight text-stone-900">
            Twiggy Genie
          </h1>
          <p className="flex items-center gap-1 text-[11px] font-medium text-stone-500">
            <ShieldCheck className="h-3 w-3 text-emerald-600" />
            Safe MCP Ordering
          </p>
        </div>
      </div>

      {/* New Chat Button */}
      <div className="p-3">
        <button
          onClick={onNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-stone-900 px-3.5 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800 active:scale-[0.99]"
        >
          <MessageSquarePlus className="h-4 w-4" />
          New Order Chat
        </button>
      </div>

      {/* Quick Actions */}
      <div className="px-3 pb-2 space-y-1">
        <button
          onClick={onOpenOrders}
          className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-200/60"
        >
          <span className="flex items-center gap-2">
            <History className="h-4 w-4 text-stone-500" />
            Order History
          </span>
          {orderCount > 0 && (
            <span className="rounded-full bg-[#F9571E]/15 px-2 py-0.5 text-[11px] font-semibold text-[#E3410D]">
              {orderCount}
            </span>
          )}
        </button>
        <button
          onClick={onOpenProfile}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-200/60"
        >
          <User className="h-4 w-4 text-stone-500" />
          Diet & Profile
        </button>
      </div>

      {/* Conversation History */}
      <div className="px-4 pt-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
        Conversations
      </div>
      <div className="flex-1 overflow-y-auto px-2 space-y-0.5">
        {conversations.length === 0 ? (
          <p className="px-3 py-4 text-xs text-stone-400">
            No conversations yet. Start a chat to order safely.
          </p>
        ) : (
          conversations.map((c) => {
            const active = c.id === activeConversationId;
            return (
              <div
                key={c.id}
                className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-sm transition cursor-pointer ${
                  active
                    ? "bg-white font-semibold text-stone-900 shadow-xs ring-1 ring-stone-200/80"
                    : "text-stone-600 hover:bg-stone-200/50"
                }`}
                onClick={() => onSelectConversation(c.id)}
              >
                <span className="truncate pr-2">{c.title}</span>
                <button
                  title="Delete conversation"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteConversation(c.id);
                  }}
                  className="rounded p-1 text-stone-400 opacity-0 transition hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Profile Footer */}
      {profile && (
        <div className="border-t border-stone-200/80 p-3 bg-white/50">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-stone-900">
                {profile.full_name}
              </p>
              <p className="truncate text-[11px] text-stone-500">
                {profile.city}
                {profile.default_budget ? ` · Budget ₹${profile.default_budget}` : ""}
              </p>
            </div>
            <button
              onClick={onLogout}
              title="Sign out"
              className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-200/70 hover:text-stone-800"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                DIET_BADGE[profile.diet] || DIET_BADGE.veg
              }`}
            >
              {profile.diet}
            </span>
            {profile.allergens.map((a) => (
              <span
                key={a}
                className="rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-700"
              >
                no {a}
              </span>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
