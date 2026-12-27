import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  LifeBuoy,
  MapPin,
  Package,
  Radio,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { subscribeOrderStream } from "../api/client";
import type { Order } from "../types";

interface OrderTrackerProps {
  token: string;
  orders: Order[];
  loading?: boolean;
  onRefresh: () => void;
  onOrderUpdated: (updated: Order) => void;
  onCancel: (orderId: string) => void;
  onNeedHelp: (orderId: string) => void;
  onStartOrdering: () => void;
}

const STAGES = [
  { key: "PLACED", label: "Placed" },
  { key: "ACCEPTED", label: "Accepted" },
  { key: "PREPARING", label: "Preparing" },
  { key: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  { key: "DELIVERED", label: "Delivered" },
];

export function OrderTracker({
  token,
  orders,
  loading = false,
  onRefresh,
  onOrderUpdated,
  onCancel,
  onNeedHelp,
  onStartOrdering,
}: OrderTrackerProps) {
  const [liveOrderId, setLiveOrderId] = useState<string | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  // Subscribe via REAL authenticated SSE to the most recent active order
  const activeOrder = orders.find(
    (o) => !["DELIVERED", "CANCELLED"].includes(o.status)
  );
  const activeId = activeOrder?.order_id || null;

  useEffect(() => {
    if (!token || !activeId) {
      setStreamConnected(false);
      setLiveOrderId(null);
      setStreamError(null);
      return;
    }
    const controller = new AbortController();
    setLiveOrderId(activeId);
    setStreamConnected(false);
    setStreamError(null);
    subscribeOrderStream(
      token,
      activeId,
      (updated) => onOrderUpdated(updated),
      controller.signal,
      {
        onOpen: () => {
          if (!controller.signal.aborted) setStreamConnected(true);
        },
        onError: (err) => {
          if (!controller.signal.aborted) {
            setStreamConnected(false);
            setStreamError(err.message);
          }
        },
      }
    )
      .catch(() => {
        if (!controller.signal.aborted) setStreamConnected(false);
      })
      .finally(() => {
        if (!controller.signal.aborted) setStreamConnected(false);
      });
    return () => {
      controller.abort();
      setStreamConnected(false);
    };
  }, [token, activeId, onOrderUpdated]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight" style={{ color: "var(--text)" }}>
            Delivery Tracking &amp; Order History
          </h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
            <span>All statuses &amp; timestamps come directly from the backend simulator.</span>
            {streamConnected && liveOrderId && (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold"
                style={{ backgroundColor: "var(--mint-soft)", color: "var(--mint-text)" }}
              >
                <Radio className="h-3 w-3 animate-pulse" />
                Live SSE ({liveOrderId})
              </span>
            )}
            {!streamConnected && streamError && (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold"
                style={{ backgroundColor: "var(--amber-soft)", color: "var(--amber)" }}
                title={streamError}
              >
                Polling fallback (SSE unavailable)
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition hover:opacity-85"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
            color: "var(--text)",
          }}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="tg-card rounded-3xl p-10 text-center space-y-3">
          <Package className="mx-auto h-10 w-10 opacity-35" style={{ color: "var(--primary)" }} />
          <h2 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
            No orders yet
          </h2>
          <p className="mx-auto max-w-sm text-xs" style={{ color: "var(--text-secondary)" }}>
            Place your first verified order to track all 5 live delivery stages here.
          </p>
          <button
            type="button"
            onClick={onStartOrdering}
            className="tg-btn-primary rounded-full px-5 py-2.5 text-xs font-bold"
          >
            Start Ordering
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const stageIdx = STAGES.findIndex((s) => s.key === order.status);
            const isCancelled = order.status === "CANCELLED";
            const isDelivered = order.status === "DELIVERED";
            const eventByStatus = new Map(order.events.map((e) => [e.to_status, e]));

            return (
              <article key={order.order_id} className="tg-card rounded-3xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-extrabold" style={{ color: "var(--text)" }}>
                        {order.order_id}
                      </span>
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                        style={{
                          backgroundColor: isCancelled
                            ? "var(--danger-soft)"
                            : isDelivered
                            ? "var(--mint-soft)"
                            : "var(--primary-soft)",
                          color: isCancelled
                            ? "var(--danger)"
                            : isDelivered
                            ? "var(--mint-text)"
                            : "var(--primary)",
                        }}
                      >
                        {order.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
                      <strong>{order.restaurant_name}</strong> ({order.restaurant_id}) ·{" "}
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="h-3 w-3" style={{ color: "var(--primary)" }} />
                        Est. {order.eta_minutes} min (prep {order.prep_minutes}m + travel {order.travel_minutes}m)
                      </span>
                      {" · "}
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <MapPin className="h-3 w-3" />
                        {order.distance_km} km
                      </span>
                    </p>
                  </div>

                  <div className="text-right tabular-nums">
                    <p className="font-display text-lg font-extrabold" style={{ color: "var(--text)" }}>
                      ₹{order.total}
                    </p>
                    <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {new Date(order.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>

                {/* Cancellation Banner */}
                {isCancelled && (
                  <div
                    className="rounded-2xl border px-3.5 py-2.5 text-xs space-y-0.5"
                    style={{
                      backgroundColor: "var(--danger-soft)",
                      borderColor: "var(--danger)",
                      color: "var(--danger)",
                    }}
                  >
                    <p className="font-bold">Order Cancelled</p>
                    <p>
                      Reason: {order.cancellation_reason || "Cancelled by user"}
                      {order.cancelled_at ? ` · ${new Date(order.cancelled_at).toLocaleString()}` : ""}
                    </p>
                  </div>
                )}

                {/* 5-Stage Lifecycle Visual Tracker with Completed Timestamps */}
                {!isCancelled && (
                  <div className="overflow-x-auto no-scrollbar">
                    <div className="grid min-w-[420px] grid-cols-5 gap-2 pt-1">
                      {STAGES.map((stage, idx) => {
                        const ev = eventByStatus.get(stage.key);
                        const done = idx <= stageIdx || Boolean(ev);
                        return (
                          <div key={stage.key} className="space-y-1.5 text-center">
                            <div className="flex items-center justify-center">
                              <span
                                className="flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-bold transition-colors"
                                style={{
                                  backgroundColor: done
                                    ? isDelivered
                                      ? "var(--mint)"
                                      : "var(--primary)"
                                    : "var(--surface-muted)",
                                  borderColor: done
                                    ? isDelivered
                                      ? "var(--mint)"
                                      : "var(--primary)"
                                    : "var(--border)",
                                  color: done ? "#FFFFFF" : "var(--text-muted)",
                                }}
                              >
                                {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : idx + 1}
                              </span>
                            </div>
                            <div
                              className="h-1.5 rounded-full transition-colors"
                              style={{
                                backgroundColor: done
                                  ? isDelivered
                                    ? "var(--mint)"
                                    : "var(--primary)"
                                  : "var(--surface-muted)",
                              }}
                            />
                            <p
                              className="text-[10px] font-bold leading-tight"
                              style={{ color: done ? "var(--text)" : "var(--text-muted)" }}
                            >
                              {stage.label}
                            </p>
                            <p className="text-[10px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                              {ev ? new Date(ev.created_at).toLocaleTimeString() : "Pending"}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Ordered Items */}
                <div
                  className="rounded-2xl border p-3 space-y-1 text-xs tabular-nums"
                  style={{
                    backgroundColor: "var(--surface-muted)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  {order.items.map((item) => (
                    <div key={item.dish_id} className="flex justify-between gap-2">
                      <span style={{ color: "var(--text)" }}>
                        <strong>{item.quantity}x</strong> {item.dish_name}
                      </span>
                      <span className="font-semibold" style={{ color: "var(--text-secondary)" }}>
                        ₹{item.line_total}
                      </span>
                    </div>
                  ))}
                  <div
                    className="mt-1.5 flex flex-wrap justify-between gap-1 border-t pt-1.5 text-[11px]"
                    style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
                  >
                    <span>
                      Subtotal ₹{order.subtotal} · Delivery ₹{order.delivery_fee} · Platform ₹{order.platform_fee}
                    </span>
                    <span className="font-mono text-[10px]">
                      conf: {order.confirmation_id.slice(0, 14)}…
                    </span>
                  </div>
                </div>

                {/* Action row: Cancel + Need Help */}
                <div className="flex flex-wrap gap-2.5">
                  {order.cancellable && (
                    <button
                      type="button"
                      onClick={() => onCancel(order.order_id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold transition hover:opacity-85"
                      style={{
                        backgroundColor: "var(--danger-soft)",
                        borderColor: "var(--danger)",
                        color: "var(--danger)",
                      }}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel Order
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onNeedHelp(order.order_id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold transition hover:opacity-85"
                    style={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border)",
                      color: "var(--text)",
                    }}
                  >
                    <LifeBuoy className="h-3.5 w-3.5" style={{ color: "var(--primary)" }} />
                    Need Help with this Order?
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
