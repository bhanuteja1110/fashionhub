import { describe, expect, it } from "vitest";
import {
  calculateCouponDiscount,
  normalizeCouponCode,
  validateCoupon,
} from "@spread/shared/domain";
import type { Coupon } from "@spread/shared/types";

function makeCoupon(overrides: Partial<Coupon> = {}): Coupon {
  return {
    id: "50000000-0000-4000-8000-000000000001",
    code: "WELCOME10",
    discount_type: "percentage",
    discount_value: 10,
    minimum_purchase: 799,
    maximum_discount: 500,
    start_at: "2026-01-01T00:00:00.000Z",
    expires_at: "2027-01-01T00:00:00.000Z",
    usage_limit: 100,
    usage_count: 10,
    per_customer_limit: 1,
    is_active: true,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("Coupon code normalization", () => {
  it("trims whitespace and converts code to uppercase", () => {
    expect(normalizeCouponCode("  welcome10  ")).toBe("WELCOME10");
    expect(normalizeCouponCode("Spread_250")).toBe("SPREAD_250");
    expect(normalizeCouponCode("\tsave-20\n")).toBe("SAVE-20");
  });
});

describe("Coupon discount calculation", () => {
  it("calculates percentage discount without exceeding maximum_discount cap", () => {
    const pctWithCap = makeCoupon({
      discount_type: "percentage",
      discount_value: 10,
      maximum_discount: 500,
    });

    expect(calculateCouponDiscount(pctWithCap, 1500)).toBe(150);
    expect(calculateCouponDiscount(pctWithCap, 5000)).toBe(500);
    expect(calculateCouponDiscount(pctWithCap, 8000)).toBe(500);
  });

  it("calculates uncapped percentage discount with exact penny rounding", () => {
    const uncappedPct = makeCoupon({
      discount_type: "percentage",
      discount_value: 15,
      maximum_discount: null,
    });

    expect(calculateCouponDiscount(uncappedPct, 333.33)).toBe(50);
    expect(calculateCouponDiscount(uncappedPct, 1299)).toBe(194.85);
  });

  it("calculates fixed-amount discount capped at cart subtotal", () => {
    const fixed = makeCoupon({
      code: "SPREAD250",
      discount_type: "fixed",
      discount_value: 250,
      maximum_discount: null,
    });

    expect(calculateCouponDiscount(fixed, 2000)).toBe(250);
    expect(calculateCouponDiscount(fixed, 250)).toBe(250);
    expect(calculateCouponDiscount(fixed, 199.5)).toBe(199.5);
  });

  it("returns 0 for zero, negative, or non-finite subtotals", () => {
    const coupon = makeCoupon();
    expect(calculateCouponDiscount(coupon, 0)).toBe(0);
    expect(calculateCouponDiscount(coupon, -100)).toBe(0);
    expect(calculateCouponDiscount(coupon, NaN)).toBe(0);
    expect(calculateCouponDiscount(coupon, Infinity)).toBe(0);
  });
});

describe("Coupon eligibility validation", () => {
  const now = new Date("2026-06-15T12:00:00.000Z");

  it("rejects missing coupons with NOT_FOUND", () => {
    expect(validateCoupon({ coupon: null, subtotal: 1000, now })).toMatchObject({
      valid: false,
      code: "NOT_FOUND",
    });
    expect(validateCoupon({ coupon: undefined, subtotal: 1000, now })).toMatchObject({
      valid: false,
      code: "NOT_FOUND",
    });
  });

  it("rejects empty carts with EMPTY_CART", () => {
    const result = validateCoupon({ coupon: makeCoupon(), subtotal: 0, now });
    expect(result).toMatchObject({ valid: false, code: "EMPTY_CART" });
  });

  it("rejects inactive coupons with INACTIVE", () => {
    const result = validateCoupon({
      coupon: makeCoupon({ is_active: false }),
      subtotal: 1500,
      now,
    });
    expect(result).toMatchObject({ valid: false, code: "INACTIVE" });
  });

  it("enforces start_at and expires_at date windows including boundary instants", () => {
    const notYetStarted = makeCoupon({ start_at: "2026-06-15T12:00:01.000Z" });
    expect(validateCoupon({ coupon: notYetStarted, subtotal: 1500, now })).toMatchObject({
      valid: false,
      code: "NOT_STARTED",
    });

    const exactStart = makeCoupon({ start_at: "2026-06-15T12:00:00.000Z" });
    expect(validateCoupon({ coupon: exactStart, subtotal: 1500, now }).valid).toBe(true);

    const exactExpiry = makeCoupon({ expires_at: "2026-06-15T12:00:00.000Z" });
    expect(validateCoupon({ coupon: exactExpiry, subtotal: 1500, now })).toMatchObject({
      valid: false,
      code: "EXPIRED",
    });

    const pastExpiry = makeCoupon({ expires_at: "2026-06-14T23:59:59.000Z" });
    expect(validateCoupon({ coupon: pastExpiry, subtotal: 1500, now })).toMatchObject({
      valid: false,
      code: "EXPIRED",
    });

    const perpetual = makeCoupon({ start_at: null, expires_at: null });
    expect(validateCoupon({ coupon: perpetual, subtotal: 1500, now }).valid).toBe(true);
  });

  it("enforces minimum_purchase threshold down to the exact paisa", () => {
    const coupon = makeCoupon({ minimum_purchase: 799 });

    const belowByOnePaisa = validateCoupon({ coupon, subtotal: 798.99, now });
    expect(belowByOnePaisa).toMatchObject({
      valid: false,
      code: "MINIMUM_PURCHASE_NOT_MET",
    });

    const exactBoundary = validateCoupon({ coupon, subtotal: 799.0, now });
    expect(exactBoundary.valid).toBe(true);
    if (exactBoundary.valid) {
      expect(exactBoundary.discountAmount).toBe(79.9);
    }
  });

  it("enforces global usage_limit and allows unlimited when usage_limit is null", () => {
    const exhausted = makeCoupon({ usage_limit: 50, usage_count: 50 });
    expect(validateCoupon({ coupon: exhausted, subtotal: 1500, now })).toMatchObject({
      valid: false,
      code: "USAGE_LIMIT_REACHED",
    });

    const oneRemaining = makeCoupon({ usage_limit: 50, usage_count: 49 });
    expect(validateCoupon({ coupon: oneRemaining, subtotal: 1500, now }).valid).toBe(true);

    const unlimited = makeCoupon({ usage_limit: null, usage_count: 99999 });
    expect(validateCoupon({ coupon: unlimited, subtotal: 1500, now }).valid).toBe(true);
  });

  it("enforces per_customer_limit accurately", () => {
    const singleUse = makeCoupon({ per_customer_limit: 1 });
    expect(
      validateCoupon({ coupon: singleUse, subtotal: 1500, customerRedemptionCount: 1, now })
    ).toMatchObject({
      valid: false,
      code: "PER_CUSTOMER_LIMIT_REACHED",
    });

    const multiUse = makeCoupon({ per_customer_limit: 3 });
    expect(
      validateCoupon({ coupon: multiUse, subtotal: 1500, customerRedemptionCount: 2, now }).valid
    ).toBe(true);
    expect(
      validateCoupon({ coupon: multiUse, subtotal: 1500, customerRedemptionCount: 3, now })
    ).toMatchObject({
      valid: false,
      code: "PER_CUSTOMER_LIMIT_REACHED",
    });
  });

  it("returns valid coupon result with exact computed discount for percentage and fixed coupons", () => {
    const pctResult = validateCoupon({
      coupon: makeCoupon({ discount_type: "percentage", discount_value: 20, maximum_discount: 400 }),
      subtotal: 3000,
      customerRedemptionCount: 0,
      now,
    });
    expect(pctResult.valid).toBe(true);
    if (pctResult.valid) {
      expect(pctResult.discountAmount).toBe(400);
      expect(pctResult.coupon.code).toBe("WELCOME10");
    }

    const fixedResult = validateCoupon({
      coupon: makeCoupon({
        code: "FLAT300",
        discount_type: "fixed",
        discount_value: 300,
        minimum_purchase: 100,
        maximum_discount: null,
      }),
      subtotal: 200,
      customerRedemptionCount: 0,
      now,
    });
    expect(fixedResult.valid).toBe(true);
    if (fixedResult.valid) {
      expect(fixedResult.discountAmount).toBe(200);
    }
  });
});
