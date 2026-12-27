import { RefreshCw, X, XCircle } from "lucide-react";
import type { Order } from "../types";

interface OrdersDrawerProps {
  orders: Order[];
  onRefresh: () => void;
  onCancel: (orderId: string) => void;
  onClose: () => void;
}

const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

export function OrdersDrawer({ orders, onRefresh, onCancel, onClose }: OrdersDrawerProps) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <h3 className="font-display text-base font-bold text-stone-900">
            Order History & Live Status
          </h3>
          <div className="flex items-center gap-1">
            <button
              onClick={onRefresh}
              title="Refresh statuses"
              className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {orders.length === 0 ? (
            <p className="text-center text-sm text-stone-400 py-12">
              No orders placed yet.
            </p>
          ) : (
            orders.map((order) => {
              const stageIdx = STAGES.indexOf(order.status);
              const isCancelled = order.status === "CANCELLED";
              return (
                <div
                  key={order.order_id}
                  className="rounded-2xl border border-stone-200 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-bold text-stone-900">
                        {order.order_id}
                      </p>
                      <p className="text-xs text-stone-500">
                        {order.restaurant_name} · ₹{order.total} · {order.eta_minutes} min ETA
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        isCancelled
                          ? "bg-rose-100 text-rose-700"
                          : order.status === "DELIVERED"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-orange-100 text-[#E3410D]"
                      }`}
                    >
                      {order.status}
                    </span>
                  </div>

                  {/* Lifecycle bar */}
                  {!isCancelled && (
                    <div className="flex items-center gap-1">
                      {STAGES.map((st, idx) => (
                        <div key={st} className="flex-1">
                          <div
                            className={`h-1.5 rounded-full ${
                              idx <= stageIdx ? "bg-[#F9571E]" : "bg-stone-200"
                            }`}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <ul className="space-y-0.5 text-xs text-stone-700">
                    {order.items.map((i) => (
                      <li key={i.dish_id} className="flex justify-between">
                        <span>
                          {i.quantity}x {i.dish_name}
                        </span>
                        <span className="font-medium">₹{i.line_total}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="border-t border-stone-100 pt-2 space-y-1 text-[10px] text-stone-500">
                    {order.events.map((ev, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span className="font-semibold text-stone-700">{ev.to_status}</span>
                        <span>{new Date(ev.created_at).toLocaleTimeString()}</span>
                      </div>
                    ))}
                  </div>

                  {order.cancellable && (
                    <button
                      onClick={() => onCancel(order.order_id)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel Order
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
