import { CheckCircle2, Clock, Package, RefreshCw, XCircle } from "lucide-react";
import type { Order } from "../types";

interface OrderTrackerProps {
  orders: Order[];
  loading?: boolean;
  onRefresh: () => void;
  onCancel: (orderId: string) => void;
  onStartOrdering: () => void;
}

const STAGES = [
  { key: "PLACED", label: "Placed" },
  { key: "ACCEPTED", label: "Accepted" },
  { key: "PREPARING", label: "Preparing" },
  { key: "OUT_FOR_DELIVERY", label: "On the way" },
  { key: "DELIVERED", label: "Delivered" },
];

export function OrderTracker({
  orders,
  loading = false,
  onRefresh,
  onCancel,
  onStartOrdering,
}: OrderTrackerProps) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight" style={{ color: "var(--text)" }}>
            My Orders &amp; Live Tracking
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
            Real-time lifecycle synced from the backend simulator every 5 seconds.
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
        <div
          className="tg-card rounded-3xl p-10 text-center space-y-3"
        >
          <Package className="mx-auto h-10 w-10 opacity-35" style={{ color: "var(--primary)" }} />
          <h2 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
            No orders yet
          </h2>
          <p className="mx-auto max-w-sm text-xs" style={{ color: "var(--text-secondary)" }}>
            Ask Twiggy Genie what you're craving or browse restaurants in your city to place your first verified order.
          </p>
          <button
            type="button"
            onClick={onStartOrdering}
            className="tg-btn-primary rounded-full px-5 py-2.5 text-xs font-bold"
          >
            Order with Genie AI
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const stageIdx = STAGES.findIndex((s) => s.key === order.status);
            const isCancelled = order.status === "CANCELLED";
            const isDelivered = order.status === "DELIVERED";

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
                        {order.eta_minutes} min ETA ({order.distance_km} km)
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

                {/* 5-Stage Lifecycle Rail */}
                {!isCancelled && (
                  <div className="grid grid-cols-5 gap-1.5 pt-1">
                    {STAGES.map((stage, idx) => {
                      const done = idx <= stageIdx;
                      return (
                        <div key={stage.key} className="space-y-1.5">
                          <div
                            className="h-2 rounded-full transition-colors duration-300"
                            style={{
                              backgroundColor: done
                                ? isDelivered
                                  ? "var(--mint)"
                                  : "var(--primary)"
                                : "var(--surface-muted)",
                            }}
                          />
                          <p
                            className="text-[10px] font-semibold text-center leading-tight"
                            style={{
                              color: done ? "var(--text)" : "var(--text-muted)",
                            }}
                          >
                            {stage.label}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Items */}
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
                    className="mt-1.5 flex justify-between border-t pt-1.5 text-[11px]"
                    style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
                  >
                    <span>
                      Subtotal ₹{order.subtotal} · Delivery ₹{order.delivery_fee} · Platform ₹{order.platform_fee}
                    </span>
                    <span className="font-mono text-[10px]">
                      conf: {order.confirmation_id.slice(0, 12)}…
                    </span>
                  </div>
                </div>

                {/* Persisted Event Timeline */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                    Status Timeline
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {order.events.map((ev, idx) => (
                      <span
                        key={`${ev.to_status}-${idx}`}
                        className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold"
                        style={{
                          backgroundColor: "var(--surface)",
                          borderColor: "var(--border)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        <CheckCircle2 className="h-3 w-3" style={{ color: "var(--mint)" }} />
                        {ev.to_status} · {new Date(ev.created_at).toLocaleTimeString()}
                      </span>
                    ))}
                  </div>
                </div>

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
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
