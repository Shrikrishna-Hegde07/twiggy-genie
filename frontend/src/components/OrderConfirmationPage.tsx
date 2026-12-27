import { CheckCircle2, Clock, LifeBuoy, Package, Sparkles } from "lucide-react";
import type { Order } from "../types";

interface OrderConfirmationPageProps {
  order: Order | null;
  onTrackOrders: () => void;
  onOrderMore: () => void;
  onNeedHelp?: (orderId: string) => void;
}

export function OrderConfirmationPage({
  order,
  onTrackOrders,
  onOrderMore,
  onNeedHelp,
}: OrderConfirmationPageProps) {
  if (!order) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center space-y-3">
        <p className="text-sm font-semibold">No recent order confirmation to display.</p>
        <button type="button" onClick={onTrackOrders} className="tg-btn-primary rounded-full px-5 py-2 text-xs font-bold">
          View My Orders
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <div className="tg-card rounded-3xl p-6 sm:p-8 text-center space-y-5">
        <div
          className="mx-auto flex h-16 w-16 items-center justify-center rounded-full"
          style={{ backgroundColor: "var(--mint-soft)", color: "var(--mint)" }}
        >
          <CheckCircle2 className="h-9 w-9" />
        </div>

        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold">
            Order Confirmed!
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
            Your order <strong className="font-mono">{order.order_id}</strong> was placed with a verified single-use confirmation ID.
          </p>
        </div>

        <div
          className="rounded-2xl border p-4 text-left space-y-2 text-xs tabular-nums"
          style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
        >
          <div className="flex justify-between font-bold">
            <span>{order.restaurant_name} ({order.restaurant_id})</span>
            <span className="inline-flex items-center gap-1" style={{ color: "var(--primary)" }}>
              <Clock className="h-3.5 w-3.5" />
              {order.eta_minutes} min ETA
            </span>
          </div>
          <div className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
            {order.items.map((item) => (
              <div key={item.dish_id} className="flex justify-between py-1.5">
                <span>{item.quantity}x {item.dish_name}</span>
                <span className="font-semibold">₹{item.line_total}</span>
              </div>
            ))}
          </div>
          <div className="flex justify-between border-t pt-2 text-sm font-extrabold" style={{ borderColor: "var(--border)" }}>
            <span>Total Paid</span>
            <span>₹{order.total}</span>
          </div>
          <p className="font-mono text-[10px] break-all pt-1" style={{ color: "var(--text-muted)" }}>
            Consumed confirmation ID: {order.confirmation_id}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-1">
          <button
            type="button"
            onClick={onTrackOrders}
            className="tg-btn-primary inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-xs font-extrabold"
          >
            <Package className="h-4 w-4" />
            Track Live Status
          </button>
          <button
            type="button"
            onClick={onOrderMore}
            className="inline-flex items-center justify-center gap-2 rounded-full border px-6 py-3 text-xs font-extrabold"
            style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)", color: "var(--text)" }}
          >
            <Sparkles className="h-4 w-4" style={{ color: "var(--primary)" }} />
            Order Something Else
          </button>
          {onNeedHelp && (
            <button
              type="button"
              onClick={() => onNeedHelp(order.order_id)}
              className="inline-flex items-center justify-center gap-2 rounded-full border px-5 py-3 text-xs font-bold"
              style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)", color: "var(--text-secondary)" }}
            >
              <LifeBuoy className="h-4 w-4" style={{ color: "var(--primary)" }} />
              Need Help?
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
