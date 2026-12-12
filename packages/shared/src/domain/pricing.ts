import type { ProductVariant, PublicProduct, TaxConfiguration } from "../types";

export interface PricingLineItem {
  unitPrice: number;
  quantity: number;
  requiresShipping?: boolean;
}

export interface OrderPricingBreakdown {
  subtotal: number;
  discountAmount: number;
  discountedSubtotal: number;
  shippingCharge: number;
  taxAmount: number;
  taxAddedToTotal: number;
  totalAmount: number;
  qualifiesForFreeShipping: boolean;
  amountUntilFreeShipping: number;
}

/**
 * Convert a major currency unit amount (e.g. INR rupees) into integer minor units (paise).
 */
export function toMinorUnits(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

/**
 * Convert integer minor units (paise) back into a fixed 2-decimal number.
 */
export function fromMinorUnits(minorUnits: number): number {
  if (!Number.isFinite(minorUnits)) return 0;
  return Math.round(minorUnits) / 100;
}

/**
 * Round a currency amount to 2 decimal places using minor-unit integer rounding.
 */
export function roundCurrency(amount: number): number {
  return fromMinorUnits(toMinorUnits(amount));
}

export function addMoney(...amounts: number[]): number {
  const totalMinor = amounts.reduce((sum, val) => sum + toMinorUnits(val), 0);
  return fromMinorUnits(totalMinor);
}

export function subtractMoney(a: number, b: number): number {
  return fromMinorUnits(toMinorUnits(a) - toMinorUnits(b));
}

export function multiplyMoney(unitPrice: number, quantity: number): number {
  if (!Number.isFinite(unitPrice) || !Number.isFinite(quantity)) return 0;
  return fromMinorUnits(Math.round(toMinorUnits(unitPrice) * quantity));
}

/**
 * Calculate percentage savings between MRP (originalPrice) and sellingPrice.
 */
export function calculateDiscountPercent(
  sellingPrice: number,
  originalPrice: number | null | undefined
): number {
  if (originalPrice == null || originalPrice <= 0 || originalPrice <= sellingPrice) {
    return 0;
  }
  const savings = originalPrice - sellingPrice;
  return Math.round((savings / originalPrice) * 100);
}

/**
 * Resolve effective selling & original price for a product/variant pair.
 */
export function getEffectiveVariantPrice(
  product: Pick<PublicProduct, "selling_price" | "original_price">,
  variant?: Pick<ProductVariant, "price_override" | "original_price_override"> | null
): {
  sellingPrice: number;
  originalPrice: number | null;
  discountPercent: number;
} {
  const sellingPrice = roundCurrency(
    variant?.price_override != null ? variant.price_override : product.selling_price
  );

  const rawOriginal =
    variant?.original_price_override != null
      ? variant.original_price_override
      : variant?.price_override != null
        ? null
        : product.original_price;

  const originalPrice =
    rawOriginal != null && rawOriginal > sellingPrice
      ? roundCurrency(rawOriginal)
      : null;

  return {
    sellingPrice,
    originalPrice,
    discountPercent: calculateDiscountPercent(sellingPrice, originalPrice),
  };
}

/**
 * Deterministic shipping fee calculation mirroring place_order_transactional().
 */
export function calculateShippingCharge(params: {
  discountedSubtotal: number;
  shippingCharge: number;
  freeShippingThreshold: number;
  requiresShipping?: boolean;
}): number {
  const {
    discountedSubtotal,
    shippingCharge,
    freeShippingThreshold,
    requiresShipping = true,
  } = params;

  if (!requiresShipping) return 0;
  if (discountedSubtotal <= 0) return 0;
  if (
    freeShippingThreshold > 0 &&
    toMinorUnits(discountedSubtotal) >= toMinorUnits(freeShippingThreshold)
  ) {
    return 0;
  }
  return Math.max(0, roundCurrency(shippingCharge));
}

/**
 * Deterministic tax calculation mirroring place_order_transactional().
 */
export function calculateTaxAmount(params: {
  taxableAmount: number;
  taxConfig: TaxConfiguration;
}): { taxAmount: number; addedToTotal: number } {
  const { taxableAmount, taxConfig } = params;

  if (!taxConfig.enabled || taxConfig.rate_percent <= 0 || taxableAmount <= 0) {
    return { taxAmount: 0, addedToTotal: 0 };
  }

  if (taxConfig.inclusive) {
    const baseAmount = taxableAmount / (1 + taxConfig.rate_percent / 100);
    const taxAmount = roundCurrency(taxableAmount - baseAmount);
    return { taxAmount, addedToTotal: 0 };
  }

  const taxAmount = roundCurrency(taxableAmount * (taxConfig.rate_percent / 100));
  return { taxAmount, addedToTotal: taxAmount };
}

/**
 * Calculate complete order pricing breakdown from line items, discount, shipping, and tax config.
 */
export function calculateOrderTotals(params: {
  items: PricingLineItem[];
  discountAmount?: number;
  shippingCharge: number;
  freeShippingThreshold: number;
  taxConfig: TaxConfiguration;
}): OrderPricingBreakdown {
  const subtotalMinor = params.items.reduce(
    (sum, item) => sum + Math.round(toMinorUnits(item.unitPrice) * Math.max(0, item.quantity)),
    0
  );
  const subtotal = fromMinorUnits(subtotalMinor);

  const clampedDiscountMinor = Math.min(
    subtotalMinor,
    Math.max(0, toMinorUnits(params.discountAmount ?? 0))
  );
  const discountAmount = fromMinorUnits(clampedDiscountMinor);
  const discountedSubtotal = fromMinorUnits(Math.max(0, subtotalMinor - clampedDiscountMinor));

  const requiresShipping = params.items.some((item) => item.requiresShipping !== false);
  const shippingCharge = calculateShippingCharge({
    discountedSubtotal,
    shippingCharge: params.shippingCharge,
    freeShippingThreshold: params.freeShippingThreshold,
    requiresShipping,
  });

  const { taxAmount, addedToTotal } = calculateTaxAmount({
    taxableAmount: discountedSubtotal,
    taxConfig: params.taxConfig,
  });

  const totalAmount = addMoney(discountedSubtotal, shippingCharge, addedToTotal);
  const qualifiesForFreeShipping =
    !requiresShipping ||
    (params.freeShippingThreshold > 0 &&
      toMinorUnits(discountedSubtotal) >= toMinorUnits(params.freeShippingThreshold));

  const amountUntilFreeShipping =
    qualifiesForFreeShipping || params.freeShippingThreshold <= 0
      ? 0
      : Math.max(0, subtractMoney(params.freeShippingThreshold, discountedSubtotal));

  return {
    subtotal,
    discountAmount,
    discountedSubtotal,
    shippingCharge,
    taxAmount,
    taxAddedToTotal: addedToTotal,
    totalAmount,
    qualifiesForFreeShipping,
    amountUntilFreeShipping,
  };
}

export const DEFAULT_COD_MIN_ADVANCE_AMOUNT = 150;

export interface CodAdvanceSplit {
  /** Minimum advance required by store settings (clamped to totalAmount). */
  requiredMinAdvance: number;
  /** Upfront amount to collect online before dispatching COD order. */
  advanceAmount: number;
  /** Remaining cash/UPI balance to collect on delivery. */
  balanceOnDelivery: number;
  /** True when an upfront online advance payment is required to confirm COD. */
  requiresOnlineAdvance: boolean;
  /** True when requestedAdvance satisfies [requiredMinAdvance, totalAmount]. */
  isValid: boolean;
  /** Validation error message when isValid is false. */
  errorMessage?: string;
}

/**
 * Deterministic Partial COD advance split calculation mirroring place_order_transactional().
 * Enforces a minimum upfront online advance (default ₹150) while allowing the customer
 * to optionally pay more upfront (up to the full order total).
 */
export function calculateCodAdvanceSplit(params: {
  totalAmount: number;
  minAdvanceConfig: number | null | undefined;
  requestedAdvance?: number | null;
}): CodAdvanceSplit {
  const totalMinor = Math.max(0, toMinorUnits(params.totalAmount));
  const total = fromMinorUnits(totalMinor);
  const configuredMinMinor = Math.max(0, toMinorUnits(params.minAdvanceConfig ?? 0));

  if (configuredMinMinor <= 0 || totalMinor <= 0) {
    return {
      requiredMinAdvance: 0,
      advanceAmount: 0,
      balanceOnDelivery: total,
      requiresOnlineAdvance: false,
      isValid: true,
    };
  }

  const requiredMinMinor = Math.min(totalMinor, configuredMinMinor);
  const requiredMinAdvance = fromMinorUnits(requiredMinMinor);

  const requestedRaw = params.requestedAdvance;
  const hasExplicitRequest = requestedRaw !== undefined && requestedRaw !== null;
  const chosenMinor = hasExplicitRequest ? toMinorUnits(requestedRaw) : requiredMinMinor;
  const chosenAdvance = fromMinorUnits(chosenMinor);

  if (hasExplicitRequest && (!Number.isFinite(requestedRaw) || chosenMinor < requiredMinMinor)) {
    return {
      requiredMinAdvance,
      advanceAmount: chosenAdvance,
      balanceOnDelivery: fromMinorUnits(Math.max(0, totalMinor - Math.max(0, chosenMinor))),
      requiresOnlineAdvance: true,
      isValid: false,
      errorMessage: `Minimum COD advance payment is ${formatCurrency(requiredMinAdvance)}.`,
    };
  }

  if (hasExplicitRequest && chosenMinor > totalMinor) {
    return {
      requiredMinAdvance,
      advanceAmount: chosenAdvance,
      balanceOnDelivery: 0,
      requiresOnlineAdvance: true,
      isValid: false,
      errorMessage: `COD advance payment cannot exceed the order total of ${formatCurrency(total)}.`,
    };
  }

  const balanceOnDelivery = fromMinorUnits(Math.max(0, totalMinor - chosenMinor));

  return {
    requiredMinAdvance,
    advanceAmount: chosenAdvance,
    balanceOnDelivery,
    requiresOnlineAdvance: true,
    isValid: true,
  };
}

/**
 * Format a numeric monetary value for UI display (defaults to INR / en-IN).
 */
export function formatCurrency(
  amount: number,
  currency = "INR",
  options?: { locale?: string; alwaysShowDecimals?: boolean }
): string {
  const normalizedCurrency = (currency || "INR").toUpperCase();
  const locale =
    options?.locale ?? (normalizedCurrency === "INR" ? "en-IN" : "en-US");
  const safeAmount = Number.isFinite(amount) ? roundCurrency(amount) : 0;
  const hasFraction = Math.abs(safeAmount % 1) > 0.0001;
  const showDecimals = options?.alwaysShowDecimals || hasFraction;

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: normalizedCurrency,
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safeAmount);
}
