import type { Order, OrderStatus, PaymentMethod, PaymentStatus } from "../types";
import { addMoney, roundCurrency } from "./pricing";

/**
 * Linear fulfillment progression (excluding terminal cancellation branch).
 */
export const ORDER_STATUS_FLOW: readonly OrderStatus[] = [
  "pending",
  "confirmed",
  "processing",
  "packed",
  "shipped",
  "delivered",
] as const;

/**
 * Strict Order Lifecycle State Machine.
 * Mirrors supabase/migrations/20261211000003_transactional_rpcs.sql exactly.
 */
export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["processing", "cancelled"],
  processing: ["packed", "cancelled"],
  packed: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  processing: "Processing",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: "Unpaid",
  pending: "Pending",
  paid: "Paid",
  failed: "Failed",
  refunded: "Refunded",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cod: "Cash on Delivery",
  razorpay: "Online Payment (Razorpay)",
};

/**
 * Verify whether an order can transition from `from` to `to`.
 */
export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return false;
  return ORDER_STATUS_TRANSITIONS[from].includes(to);
}

/**
 * Return allowed next lifecycle statuses for a given current status.
 */
export function getAllowedNextOrderStatuses(current: OrderStatus): readonly OrderStatus[] {
  return ORDER_STATUS_TRANSITIONS[current];
}

/**
 * Customers may self-cancel only while the order is Pending or Confirmed.
 */
export function canCustomerCancelOrder(status: OrderStatus): boolean {
  return status === "pending" || status === "confirmed";
}

/**
 * Determine whether transitioning an order should restore inventory stock.
 */
export function shouldRestoreStockOnTransition(
  from: OrderStatus,
  to: OrderStatus,
  stockRestoredAt: string | null | undefined
): boolean {
  return to === "cancelled" && from !== "cancelled" && !stockRestoredAt;
}

/**
 * Canonical revenue eligibility rule for owner analytics & KPIs:
 * - Cancelled orders NEVER count as revenue.
 * - Failed or refunded payments NEVER count as revenue.
 * - Verified paid orders (Razorpay paid or settled COD) count.
 * - Delivered COD orders count even if payment settlement sync is pending.
 */
export function isOrderRevenueEligible(
  order: Pick<Order, "order_status" | "payment_method" | "payment_status">
): boolean {
  if (order.order_status === "cancelled") return false;
  if (order.payment_status === "failed" || order.payment_status === "refunded") {
    return false;
  }
  if (order.payment_status === "paid") return true;
  if (order.payment_method === "cod" && order.order_status === "delivered") {
    return true;
  }
  return false;
}

/**
 * Compute total realized revenue across eligible orders using fixed-precision math.
 */
export function calculateRealizedRevenue(
  orders: Pick<Order, "order_status" | "payment_method" | "payment_status" | "total_amount">[]
): number {
  const eligibleAmounts = orders
    .filter(isOrderRevenueEligible)
    .map((order) => order.total_amount);
  return addMoney(...eligibleAmounts);
}

/**
 * Compute Average Order Value (AOV) across revenue-eligible orders.
 */
export function calculateAverageOrderValue(
  orders: Pick<Order, "order_status" | "payment_method" | "payment_status" | "total_amount">[]
): number {
  const eligible = orders.filter(isOrderRevenueEligible);
  if (eligible.length === 0) return 0;
  const total = addMoney(...eligible.map((o) => o.total_amount));
  return roundCurrency(total / eligible.length);
}
