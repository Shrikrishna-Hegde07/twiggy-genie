import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  LifeBuoy,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { api } from "../api/client";
import type {
  IssueCategory,
  Order,
  SupportDraft,
  SupportRequestType,
  SupportTicket,
} from "../types";

interface SupportPageProps {
  token: string;
  orders: Order[];
  initialDraft?: SupportDraft | null;
  onAskGenieSupport: () => void;
  onDraftConsumed?: () => void;
}

const CATEGORIES: { value: IssueCategory; label: string }[] = [
  { value: "MISSING_ITEMS", label: "Missing food items" },
  { value: "INCORRECT_ITEMS", label: "Incorrect food items" },
  { value: "DAMAGED_PACKAGING", label: "Damaged food packaging" },
  { value: "POOR_QUALITY", label: "Poor food quality" },
  { value: "WRONG_RESTAURANT", label: "Wrong restaurant order" },
  { value: "DELAYED_DELIVERY", label: "Delayed delivery" },
  { value: "NOT_DELIVERED", label: "Order not delivered" },
  { value: "OTHER", label: "Other order-related problem" },
];

const REQUEST_TYPES: { value: SupportRequestType; label: string }[] = [
  { value: "REFUND_INVESTIGATION", label: "Refund investigation" },
  { value: "MISSING_ITEM_ASSISTANCE", label: "Missing item assistance" },
  { value: "REPLACEMENT_REQUEST", label: "Incorrect item replacement request" },
  { value: "DAMAGED_ITEM_ASSISTANCE", label: "Damaged item assistance" },
  { value: "CANCELLATION_ASSISTANCE", label: "Order cancellation assistance" },
];

const TICKET_STEPS = ["SUBMITTED", "UNDER_REVIEW", "APPROVED", "RESOLVED"];

export function SupportPage({
  token,
  orders,
  initialDraft,
  onAskGenieSupport,
  onDraftConsumed,
}: SupportPageProps) {
  const [tab, setTab] = useState<"home" | "report" | "tickets" | "detail">(
    initialDraft ? "report" : "home"
  );
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [loading, setLoading] = useState(false);

  // Form state
  const [orderId, setOrderId] = useState(initialDraft?.order_id || orders[0]?.order_id || "");
  const [category, setCategory] = useState<IssueCategory>(
    initialDraft?.issue_category || "MISSING_ITEMS"
  );
  const [requestType, setRequestType] = useState<SupportRequestType>(
    initialDraft?.request_type || "REFUND_INVESTIGATION"
  );
  const [description, setDescription] = useState(initialDraft?.description || "");
  const [refundAmount, setRefundAmount] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadTickets = async () => {
    setLoading(true);
    try {
      setTickets(await api.listSupportTickets(token));
    } catch (err) {
      setFormMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Could not load support tickets.",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTickets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (!initialDraft) return;
    setOrderId(initialDraft.order_id || orders[0]?.order_id || "");
    setCategory(initialDraft.issue_category);
    setRequestType(initialDraft.request_type);
    setDescription(initialDraft.description);
    setTab("report");
    onDraftConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDraft]);

  const selectedOrder = orders.find((o) => o.order_id === orderId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormMsg(null);
    if (!orderId) {
      setFormMsg({ type: "err", text: "Please select an order first." });
      return;
    }
    const amt = refundAmount.trim() ? Number(refundAmount) : null;
    if (amt !== null && (Number.isNaN(amt) || amt < 0)) {
      setFormMsg({ type: "err", text: "Requested refund amount must be a valid non-negative number." });
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.createSupportTicket(token, {
        order_id: orderId,
        issue_category: category,
        request_type: requestType,
        description: description.trim(),
        requested_refund_amount: amt,
      });
      await loadTickets();
      setSelectedTicket(created);
      setDescription("");
      setRefundAmount("");
      setFormMsg({
        type: "ok",
        text: `Ticket ${created.ticket_id} submitted for review. No automatic refund has been approved.`,
      });
      setTab("detail");
    } catch (err) {
      setFormMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Could not submit ticket.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openTicket = async (tid: string) => {
    try {
      const fresh = await api.getSupportTicket(token, tid);
      setSelectedTicket(fresh);
      setTab("detail");
    } catch (err) {
      setFormMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Could not open ticket details.",
      });
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-2">
            <LifeBuoy className="h-6 w-6" style={{ color: "var(--primary)" }} />
            Help &amp; Support
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
            Report order issues, request refund investigations or replacements, and track ticket resolutions.
          </p>
        </div>
        <button
          type="button"
          onClick={onAskGenieSupport}
          className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold"
          style={{ backgroundColor: "var(--primary-soft)", color: "var(--primary)" }}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Ask Genie for help
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["home", "Support Home"],
            ["report", "Report an Issue"],
            ["tickets", `My Tickets (${tickets.length})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className="rounded-full border px-4 py-2 text-xs font-bold transition"
            style={{
              backgroundColor: tab === k ? "var(--primary)" : "var(--surface)",
              borderColor: tab === k ? "var(--primary)" : "var(--border)",
              color: tab === k ? "#FFFFFF" : "var(--text-secondary)",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Honest Simulation Disclosure */}
      <div
        className="flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs"
        style={{
          backgroundColor: "var(--amber-soft)",
          borderColor: "var(--amber)",
          color: "var(--amber)",
        }}
      >
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
        <span>
          <strong>Transparency notice:</strong> Refund and replacement requests are never auto-approved.
          This demo represents resolutions as simulated support records — no real bank or payment transfer occurs.
        </span>
      </div>

      {/* HOME TAB */}
      {tab === "home" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setTab("report")}
            className="tg-card tg-card-interactive rounded-3xl p-5 text-left space-y-2"
          >
            <h2 className="font-display text-base font-extrabold">Report an Order Problem</h2>
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Missing items, wrong dish, damaged packaging, poor quality, delayed or undelivered orders.
            </p>
          </button>
          <button
            type="button"
            onClick={() => setTab("tickets")}
            className="tg-card tg-card-interactive rounded-3xl p-5 text-left space-y-2"
          >
            <h2 className="font-display text-base font-extrabold">
              Track My Support Tickets ({tickets.length})
            </h2>
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Check status transitions from SUBMITTED → UNDER_REVIEW → APPROVED / REJECTED → RESOLVED.
            </p>
          </button>
          <div className="tg-card sm:col-span-2 rounded-3xl p-5 space-y-2 text-xs" style={{ color: "var(--text-secondary)" }}>
            <div className="flex items-center gap-1.5 font-bold" style={{ color: "var(--mint-text)" }}>
              <ShieldCheck className="h-4 w-4" />
              Strict Order Ownership &amp; Deduplication
            </div>
            <p>
              You can only file support requests for orders owned by your authenticated account, and duplicate open tickets for the same order and issue category are blocked automatically.
            </p>
          </div>
        </div>
      )}

      {/* REPORT FORM TAB */}
      {tab === "report" && (
        <form onSubmit={handleSubmit} className="tg-card rounded-3xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-lg font-extrabold">Submit a Support Request</h2>

          {orders.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              You haven&apos;t placed any orders yet, so there are no orders to report an issue for.
            </p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Select Order
                  </label>
                  <select
                    required
                    value={orderId}
                    onChange={(e) => setOrderId(e.target.value)}
                    className="w-full rounded-xl border py-2.5 pl-3 pr-8 text-xs sm:text-sm truncate"
                    style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
                  >
                    {orders.map((o) => (
                      <option key={o.order_id} value={o.order_id}>
                        {o.order_id} · {o.restaurant_name} (₹{o.total})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Issue Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as IssueCategory)}
                    className="w-full rounded-xl border px-3 py-2.5 text-sm"
                    style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Request Type
                  </label>
                  <select
                    value={requestType}
                    onChange={(e) => setRequestType(e.target.value as SupportRequestType)}
                    className="w-full rounded-xl border px-3 py-2.5 text-sm"
                    style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
                  >
                    {REQUEST_TYPES.map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Requested Refund Amount (₹, optional{selectedOrder ? ` · max ₹${selectedOrder.total}` : ""})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={selectedOrder?.total || 100000}
                    value={refundAmount}
                    onChange={(e) => setRefundAmount(e.target.value)}
                    placeholder="Leave blank if not requesting refund"
                    className="w-full rounded-xl border px-3 py-2.5 text-sm tabular-nums"
                    style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                  Describe what happened (min 10 characters)
                </label>
                <textarea
                  required
                  minLength={10}
                  maxLength={2000}
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Share which dish was missing, incorrect, damaged, or delayed…"
                  className="w-full rounded-xl border px-3 py-2.5 text-sm"
                  style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
                />
              </div>

              {formMsg && (
                <div
                  className="rounded-xl border px-3 py-2 text-xs font-semibold"
                  style={{
                    backgroundColor: formMsg.type === "ok" ? "var(--mint-soft)" : "var(--danger-soft)",
                    borderColor: formMsg.type === "ok" ? "var(--mint)" : "var(--danger)",
                    color: formMsg.type === "ok" ? "var(--mint-text)" : "var(--danger)",
                  }}
                >
                  {formMsg.text}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="tg-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? "Submitting…" : "Approve & Submit Support Request"}
              </button>
            </>
          )}
        </form>
      )}

      {/* MY TICKETS LIST */}
      {tab === "tickets" && (
        <div className="space-y-3">
          {loading ? (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>Loading tickets…</p>
          ) : tickets.length === 0 ? (
            <div className="tg-card rounded-3xl p-10 text-center space-y-2">
              <p className="text-sm font-bold">No support tickets yet</p>
              <button type="button" onClick={() => setTab("report")} className="tg-btn-primary rounded-full px-4 py-2 text-xs font-bold">
                Report an Issue
              </button>
            </div>
          ) : (
            tickets.map((t) => (
              <button
                key={t.ticket_id}
                type="button"
                onClick={() => openTicket(t.ticket_id)}
                className="tg-card tg-card-interactive w-full rounded-2xl p-4 text-left space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-extrabold">{t.ticket_id}</span>
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase"
                    style={{
                      backgroundColor:
                        t.status === "REJECTED"
                          ? "var(--danger-soft)"
                          : t.status === "APPROVED" || t.status === "RESOLVED"
                          ? "var(--mint-soft)"
                          : "var(--primary-soft)",
                      color:
                        t.status === "REJECTED"
                          ? "var(--danger)"
                          : t.status === "APPROVED" || t.status === "RESOLVED"
                          ? "var(--mint-text)"
                          : "var(--primary)",
                    }}
                  >
                    {t.status}
                  </span>
                </div>
                <p className="text-xs font-semibold">
                  {t.issue_category.replace(/_/g, " ")} · {t.request_type.replace(/_/g, " ")}
                </p>
                <p className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                  Order {t.order_id} ({t.restaurant_name}) — {t.description}
                </p>
              </button>
            ))
          )}
        </div>
      )}

      {/* TICKET DETAIL */}
      {tab === "detail" && selectedTicket && (
        <div className="tg-card rounded-3xl p-5 sm:p-6 space-y-5">
          <button
            type="button"
            onClick={() => setTab("tickets")}
            className="inline-flex items-center gap-1.5 text-xs font-bold"
            style={{ color: "var(--primary)" }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to My Tickets
          </button>

          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-mono text-lg font-extrabold">{selectedTicket.ticket_id}</h2>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Order <strong>{selectedTicket.order_id}</strong> ({selectedTicket.restaurant_name}) ·{" "}
                {selectedTicket.issue_category.replace(/_/g, " ")}
              </p>
            </div>
            <span
              className="rounded-full px-3 py-1 text-xs font-bold uppercase"
              style={{
                backgroundColor:
                  selectedTicket.status === "REJECTED"
                    ? "var(--danger-soft)"
                    : selectedTicket.status === "APPROVED" || selectedTicket.status === "RESOLVED"
                    ? "var(--mint-soft)"
                    : "var(--primary-soft)",
                color:
                  selectedTicket.status === "REJECTED"
                    ? "var(--danger)"
                    : selectedTicket.status === "APPROVED" || selectedTicket.status === "RESOLVED"
                    ? "var(--mint-text)"
                    : "var(--primary)",
              }}
            >
              {selectedTicket.status}
            </span>
          </div>

          {/* Resolution Status Tracker */}
          <div className="grid grid-cols-4 gap-2 pt-1">
            {TICKET_STEPS.map((st, idx) => {
              const curIdx =
                selectedTicket.status === "REJECTED"
                  ? 1
                  : TICKET_STEPS.indexOf(selectedTicket.status);
              const done = idx <= curIdx;
              const label =
                idx === 2 && selectedTicket.status === "REJECTED" ? "REJECTED" : st;
              return (
                <div key={st} className="space-y-1.5 text-center">
                  <div
                    className="h-2 rounded-full"
                    style={{
                      backgroundColor:
                        idx === 2 && selectedTicket.status === "REJECTED"
                          ? "var(--danger)"
                          : done
                          ? "var(--mint)"
                          : "var(--surface-muted)",
                    }}
                  />
                  <p className="text-[10px] font-bold" style={{ color: done ? "var(--text)" : "var(--text-muted)" }}>
                    {label.replace(/_/g, " ")}
                  </p>
                </div>
              );
            })}
          </div>

          <div
            className="rounded-2xl border p-4 text-xs space-y-1.5"
            style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
          >
            <p><strong>Request Type:</strong> {selectedTicket.request_type.replace(/_/g, " ")}</p>
            <p><strong>Description:</strong> {selectedTicket.description}</p>
            {selectedTicket.requested_refund_amount !== null && (
              <p>
                <strong>Requested Refund Amount:</strong> ₹{selectedTicket.requested_refund_amount}{" "}
                (Payment verified: {String(selectedTicket.payment_refund_verified)})
              </p>
            )}
            {selectedTicket.resolution_notes && (
              <p><strong>Resolution Notes:</strong> {selectedTicket.resolution_notes}</p>
            )}
            <p className="pt-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
              {selectedTicket.refund_disclosure}
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              Ticket Timeline
            </p>
            {selectedTicket.events.map((ev, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2 rounded-xl border px-3 py-2 text-xs"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" style={{ color: "var(--mint)" }} />
                <div>
                  <p className="font-bold">
                    {ev.to_status} · <span className="font-normal">{new Date(ev.created_at).toLocaleString()}</span>
                  </p>
                  {ev.note && <p style={{ color: "var(--text-secondary)" }}>{ev.note}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
