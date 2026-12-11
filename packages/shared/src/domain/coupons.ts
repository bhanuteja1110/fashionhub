import type { Coupon } from "../types";
import { roundCurrency, toMinorUnits } from "./pricing";

export type CouponErrorCode =
  | "NOT_FOUND"
  | "INACTIVE"
  | "NOT_STARTED"
  | "EXPIRED"
  | "MINIMUM_PURCHASE_NOT_MET"
  | "USAGE_LIMIT_REACHED"
  | "PER_CUSTOMER_LIMIT_REACHED"
  | "EMPTY_CART";

export type CouponValidationResult =
  | {
      valid: true;
      coupon: Coupon;
      discountAmount: number;
    }
  | {
      valid: false;
      code: CouponErrorCode;
      reason: string;
    };

export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase();
}

/**
 * Pure deterministic discount calculation mirroring place_order_transactional().
 */
export function calculateCouponDiscount(
  coupon: Pick<Coupon, "discount_type" | "discount_value" | "maximum_discount">,
  subtotal: number
): number {
  if (!Number.isFinite(subtotal) || subtotal <= 0) return 0;

  let discount = 0;
  if (coupon.discount_type === "percentage") {
    discount = roundCurrency((subtotal * coupon.discount_value) / 100);
    if (coupon.maximum_discount != null && discount > coupon.maximum_discount) {
      discount = roundCurrency(coupon.maximum_discount);
    }
  } else {
    discount = roundCurrency(coupon.discount_value);
  }

  return Math.max(0, Math.min(discount, roundCurrency(subtotal)));
}

/**
 * Validate coupon eligibility against cart subtotal, schedule, and redemption counts.
 */
export function validateCoupon(params: {
  coupon: Coupon | null | undefined;
  subtotal: number;
  customerRedemptionCount?: number;
  now?: Date;
}): CouponValidationResult {
  const { coupon, subtotal, customerRedemptionCount = 0, now = new Date() } = params;

  if (!coupon) {
    return {
      valid: false,
      code: "NOT_FOUND",
      reason: "Coupon code is invalid or does not exist.",
    };
  }

  if (subtotal <= 0) {
    return {
      valid: false,
      code: "EMPTY_CART",
      reason: "Add items to your cart before applying a coupon.",
    };
  }

  if (!coupon.is_active) {
    return {
      valid: false,
      code: "INACTIVE",
      reason: `Coupon ${coupon.code} is no longer active.`,
    };
  }

  const nowMs = now.getTime();
  if (coupon.start_at && new Date(coupon.start_at).getTime() > nowMs) {
    return {
      valid: false,
      code: "NOT_STARTED",
      reason: `Coupon ${coupon.code} is not active yet.`,
    };
  }

  if (coupon.expires_at && new Date(coupon.expires_at).getTime() <= nowMs) {
    return {
      valid: false,
      code: "EXPIRED",
      reason: `Coupon ${coupon.code} has expired.`,
    };
  }

  if (toMinorUnits(subtotal) < toMinorUnits(coupon.minimum_purchase)) {
    return {
      valid: false,
      code: "MINIMUM_PURCHASE_NOT_MET",
      reason: `Minimum order of ₹${coupon.minimum_purchase.toFixed(0)} required for ${coupon.code}.`,
    };
  }

  if (coupon.usage_limit !== null && coupon.usage_count >= coupon.usage_limit) {
    return {
      valid: false,
      code: "USAGE_LIMIT_REACHED",
      reason: `Coupon ${coupon.code} has reached its maximum redemptions.`,
    };
  }

  if (customerRedemptionCount >= coupon.per_customer_limit) {
    return {
      valid: false,
      code: "PER_CUSTOMER_LIMIT_REACHED",
      reason: `You have already used coupon ${coupon.code} the maximum number of times.`,
    };
  }

  const discountAmount = calculateCouponDiscount(coupon, subtotal);

  return {
    valid: true,
    coupon,
    discountAmount,
  };
}
