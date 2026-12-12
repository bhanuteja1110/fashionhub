import { describe, expect, it } from "vitest";
import {
  calculateAverageOrderValue,
  calculateRealizedRevenue,
  canCustomerCancelOrder,
  canTransitionOrderStatus,
  getAllowedNextOrderStatuses,
  getOrderOnlinePayableAmount,
  isOrderRevenueEligible,
  isPartialCodOrder,
  ORDER_STATUS_FLOW,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TRANSITIONS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  shouldRestoreStockOnTransition,
} from "@spread/shared/domain";
import type { OrderStatus } from "@spread/shared/types";

const ALL_STATUSES: readonly OrderStatus[] = [
  "pending",
  "confirmed",
  "processing",
  "packed",
  "shipped",
  "delivered",
  "cancelled",
];

const EXPECTED_TRANSITION_MATRIX: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["processing", "cancelled"],
  processing: ["packed", "cancelled"],
  packed: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

describe("Order status transition state machine (complete 7x7 matrix)", () => {
  it("matches every valid and invalid (from -> to) transition across all 49 pairs", () => {
    for (const from of ALL_STATUSES) {
      const allowed = EXPECTED_TRANSITION_MATRIX[from];
      expect(getAllowedNextOrderStatuses(from)).toEqual(allowed);
      expect(ORDER_STATUS_TRANSITIONS[from]).toEqual(allowed);

      for (const to of ALL_STATUSES) {
        const expected = allowed.includes(to);
        expect(
          canTransitionOrderStatus(from, to),
          `Transition ${from} -> ${to} should be ${expected}`
        ).toBe(expected);
      }
    }
  });

  it("treats delivered and cancelled as strict terminal states with zero outgoing transitions", () => {
    for (const target of ALL_STATUSES) {
      expect(canTransitionOrderStatus("delivered", target)).toBe(false);
      expect(canTransitionOrderStatus("cancelled", target)).toBe(false);
    }
    expect(getAllowedNextOrderStatuses("delivered")).toEqual([]);
    expect(getAllowedNextOrderStatuses("cancelled")).toEqual([]);
  });

  it("forbids skipping fulfillment steps, moving backwards, and cancelling shipped orders", () => {
    expect(canTransitionOrderStatus("pending", "processing")).toBe(false);
    expect(canTransitionOrderStatus("pending", "shipped")).toBe(false);
    expect(canTransitionOrderStatus("pending", "delivered")).toBe(false);
    expect(canTransitionOrderStatus("confirmed", "packed")).toBe(false);
    expect(canTransitionOrderStatus("processing", "confirmed")).toBe(false);
    expect(canTransitionOrderStatus("shipped", "packed")).toBe(false);
    expect(canTransitionOrderStatus("shipped", "cancelled")).toBe(false);
  });

  it("defines linear fulfillment flow and UI labels for every enum value", () => {
    expect(ORDER_STATUS_FLOW).toEqual([
      "pending",
      "confirmed",
      "processing",
      "packed",
      "shipped",
      "delivered",
    ]);
    for (const status of ALL_STATUSES) {
      expect(ORDER_STATUS_LABELS[status]).toBeTruthy();
    }
    expect(PAYMENT_METHOD_LABELS.cod).toBeTruthy();
    expect(PAYMENT_METHOD_LABELS.razorpay).toBeTruthy();
    expect(PAYMENT_STATUS_LABELS.paid).toBe("Paid");
    expect(PAYMENT_STATUS_LABELS.partially_paid).toBe("Partially Paid");
  });

  it("identifies Partial COD orders and resolves expected online charge amounts", () => {
    expect(isPartialCodOrder({ payment_method: "cod", cod_advance_amount: 150 })).toBe(true);
    expect(isPartialCodOrder({ payment_method: "cod", cod_advance_amount: 0 })).toBe(false);
    expect(isPartialCodOrder({ payment_method: "razorpay", cod_advance_amount: 0 })).toBe(false);

    expect(
      getOrderOnlinePayableAmount({
        payment_method: "cod",
        total_amount: 1299,
        cod_advance_amount: 150,
      })
    ).toBe(150);

    expect(
      getOrderOnlinePayableAmount({
        payment_method: "razorpay",
        total_amount: 1299,
        cod_advance_amount: 0,
      })
    ).toBe(1299);
  });
});

describe("Customer self-cancellation permissions", () => {
  it("allows customers to self-cancel ONLY while order is pending or confirmed", () => {
    expect(canCustomerCancelOrder("pending")).toBe(true);
    expect(canCustomerCancelOrder("confirmed")).toBe(true);

    expect(canCustomerCancelOrder("processing")).toBe(false);
    expect(canCustomerCancelOrder("packed")).toBe(false);
    expect(canCustomerCancelOrder("shipped")).toBe(false);
    expect(canCustomerCancelOrder("delivered")).toBe(false);
    expect(canCustomerCancelOrder("cancelled")).toBe(false);
  });
});

describe("Stock restoration trigger guards", () => {
  it("triggers restoration only on first transition into cancelled when stock_restored_at is null", () => {
    expect(shouldRestoreStockOnTransition("pending", "cancelled", null)).toBe(true);
    expect(shouldRestoreStockOnTransition("confirmed", "cancelled", undefined)).toBe(true);
    expect(shouldRestoreStockOnTransition("processing", "cancelled", null)).toBe(true);
    expect(shouldRestoreStockOnTransition("packed", "cancelled", null)).toBe(true);
  });

  it("blocks restoration when stock was already restored, already cancelled, or not cancelling", () => {
    expect(
      shouldRestoreStockOnTransition("confirmed", "cancelled", "2026-12-11T08:00:00.000Z")
    ).toBe(false);
    expect(shouldRestoreStockOnTransition("cancelled", "cancelled", null)).toBe(false);
    expect(shouldRestoreStockOnTransition("pending", "confirmed", null)).toBe(false);
    expect(shouldRestoreStockOnTransition("shipped", "delivered", null)).toBe(false);
  });
});

describe("Revenue eligibility, realized revenue, and AOV calculations", () => {
  it("excludes cancelled orders, failed/refunded payments, unpaid razorpay, and undelivered unpaid COD", () => {
    expect(
      isOrderRevenueEligible({
        order_status: "cancelled",
        payment_method: "razorpay",
        payment_status: "paid",
      })
    ).toBe(false);

    expect(
      isOrderRevenueEligible({
        order_status: "cancelled",
        payment_method: "cod",
        payment_status: "unpaid",
      })
    ).toBe(false);

    expect(
      isOrderRevenueEligible({
        order_status: "pending",
        payment_method: "razorpay",
        payment_status: "pending",
      })
    ).toBe(false);

    expect(
      isOrderRevenueEligible({
        order_status: "confirmed",
        payment_method: "razorpay",
        payment_status: "unpaid",
      })
    ).toBe(false);

    expect(
      isOrderRevenueEligible({
        order_status: "confirmed",
        payment_method: "razorpay",
        payment_status: "failed",
      })
    ).toBe(false);

    expect(
      isOrderRevenueEligible({
        order_status: "delivered",
        payment_method: "razorpay",
        payment_status: "refunded",
      })
    ).toBe(false);

    expect(
      isOrderRevenueEligible({
        order_status: "shipped",
        payment_method: "cod",
        payment_status: "unpaid",
      })
    ).toBe(false);

    expect(
      isOrderRevenueEligible({
        order_status: "confirmed",
        payment_method: "cod",
        payment_status: "partially_paid",
      })
    ).toBe(false);
  });

  it("includes verified paid orders and delivered COD orders", () => {
    expect(
      isOrderRevenueEligible({
        order_status: "confirmed",
        payment_method: "razorpay",
        payment_status: "paid",
      })
    ).toBe(true);

    expect(
      isOrderRevenueEligible({
        order_status: "delivered",
        payment_method: "cod",
        payment_status: "unpaid",
      })
    ).toBe(true);

    expect(
      isOrderRevenueEligible({
        order_status: "delivered",
        payment_method: "cod",
        payment_status: "paid",
      })
    ).toBe(true);
  });

  it("calculates realized revenue and AOV with fixed-precision math", () => {
    const orders = [
      {
        order_status: "confirmed" as const,
        payment_method: "razorpay" as const,
        payment_status: "paid" as const,
        total_amount: 1299.1,
      },
      {
        order_status: "delivered" as const,
        payment_method: "cod" as const,
        payment_status: "unpaid" as const,
        total_amount: 700.2,
      },
      {
        order_status: "delivered" as const,
        payment_method: "cod" as const,
        payment_status: "paid" as const,
        total_amount: 1000.7,
      },
      // Ineligible orders below MUST NOT affect revenue or AOV denominator:
      {
        order_status: "cancelled" as const,
        payment_method: "razorpay" as const,
        payment_status: "paid" as const,
        total_amount: 9999,
      },
      {
        order_status: "pending" as const,
        payment_method: "razorpay" as const,
        payment_status: "pending" as const,
        total_amount: 4500,
      },
      {
        order_status: "packed" as const,
        payment_method: "cod" as const,
        payment_status: "unpaid" as const,
        total_amount: 2200,
      },
      {
        order_status: "delivered" as const,
        payment_method: "razorpay" as const,
        payment_status: "refunded" as const,
        total_amount: 3100,
      },
    ];

    expect(calculateRealizedRevenue(orders)).toBe(3000);
    expect(calculateAverageOrderValue(orders)).toBe(1000);
  });

  it("returns 0 for empty or all-ineligible order sets and rounds AOV to 2 decimals", () => {
    expect(calculateRealizedRevenue([])).toBe(0);
    expect(calculateAverageOrderValue([])).toBe(0);

    const onlyCancelled = [
      {
        order_status: "cancelled" as const,
        payment_method: "cod" as const,
        payment_status: "unpaid" as const,
        total_amount: 1500,
      },
    ];
    expect(calculateRealizedRevenue(onlyCancelled)).toBe(0);
    expect(calculateAverageOrderValue(onlyCancelled)).toBe(0);

    const threeEligible = [
      {
        order_status: "delivered" as const,
        payment_method: "cod" as const,
        payment_status: "paid" as const,
        total_amount: 333.33,
      },
      {
        order_status: "delivered" as const,
        payment_method: "cod" as const,
        payment_status: "paid" as const,
        total_amount: 333.33,
      },
      {
        order_status: "delivered" as const,
        payment_method: "cod" as const,
        payment_status: "paid" as const,
        total_amount: 333.34,
      },
    ];
    expect(calculateRealizedRevenue(threeEligible)).toBe(1000);
    expect(calculateAverageOrderValue(threeEligible)).toBe(333.33);
  });
});
