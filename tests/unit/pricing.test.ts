import { describe, expect, it } from "vitest";
import {
  addMoney,
  calculateCodAdvanceSplit,
  calculateDiscountPercent,
  calculateOrderTotals,
  calculateShippingCharge,
  calculateTaxAmount,
  DEFAULT_COD_MIN_ADVANCE_AMOUNT,
  formatCurrency,
  fromMinorUnits,
  getEffectiveVariantPrice,
  multiplyMoney,
  roundCurrency,
  subtractMoney,
  toMinorUnits,
} from "@spread/shared/domain";
import type { TaxConfiguration } from "@spread/shared/types";

describe("Fixed-precision currency arithmetic", () => {
  it("converts major units to integer minor units and back without drift", () => {
    expect(toMinorUnits(0)).toBe(0);
    expect(toMinorUnits(1299)).toBe(129900);
    expect(toMinorUnits(19.99)).toBe(1999);
    expect(toMinorUnits(0.01)).toBe(1);
    expect(toMinorUnits(NaN)).toBe(0);
    expect(toMinorUnits(Infinity)).toBe(0);

    expect(fromMinorUnits(1999)).toBe(19.99);
    expect(fromMinorUnits(1)).toBe(0.01);
    expect(fromMinorUnits(NaN)).toBe(0);
    expect(fromMinorUnits(-Infinity)).toBe(0);
  });

  it("rounds currency accurately to 2 decimal places", () => {
    expect(roundCurrency(19.994)).toBe(19.99);
    expect(roundCurrency(19.995)).toBe(20);
    expect(roundCurrency(123.456)).toBe(123.46);
    expect(roundCurrency(0.004)).toBe(0);
    expect(roundCurrency(0.005)).toBe(0.01);
  });

  it("eliminates IEEE-754 floating-point penny drift across addition, subtraction, and multiplication", () => {
    // Classic JS float traps: 0.1 + 0.2 = 0.30000000000000004
    expect(addMoney(0.1, 0.2)).toBe(0.3);
    expect(addMoney(0.14, 0.28)).toBe(0.42);
    expect(addMoney(19.99, 0.01, 0.01)).toBe(20.01);
    expect(addMoney(99999.99, 0.01)).toBe(100000);
    expect(addMoney(12.34, 56.78, 90.12, 0.01)).toBe(159.25);
    expect(addMoney()).toBe(0);

    expect(subtractMoney(0.3, 0.1)).toBe(0.2);
    expect(subtractMoney(1000, 0.01)).toBe(999.99);
    expect(subtractMoney(19.99, 19.99)).toBe(0);
    expect(subtractMoney(10.05, 9.95)).toBe(0.1);

    expect(multiplyMoney(0.1, 3)).toBe(0.3);
    expect(multiplyMoney(199.95, 3)).toBe(599.85);
    expect(multiplyMoney(33.33, 3)).toBe(99.99);
    expect(multiplyMoney(1499.5, 4)).toBe(5998);
    expect(multiplyMoney(NaN, 5)).toBe(0);
    expect(multiplyMoney(100, Infinity)).toBe(0);
  });
});

describe("Discount percentage calculations", () => {
  it("computes rounded integer savings percentage when originalPrice > sellingPrice", () => {
    expect(calculateDiscountPercent(500, 1000)).toBe(50);
    expect(calculateDiscountPercent(1299, 1699)).toBe(24);
    expect(calculateDiscountPercent(2999, 3799)).toBe(21);
    expect(calculateDiscountPercent(4299, 5299)).toBe(19);
    expect(calculateDiscountPercent(0, 100)).toBe(100);
  });

  it("returns 0 when originalPrice is missing, zero, negative, or not greater than sellingPrice", () => {
    expect(calculateDiscountPercent(999, null)).toBe(0);
    expect(calculateDiscountPercent(999, undefined)).toBe(0);
    expect(calculateDiscountPercent(999, 0)).toBe(0);
    expect(calculateDiscountPercent(999, -500)).toBe(0);
    expect(calculateDiscountPercent(999, 999)).toBe(0);
    expect(calculateDiscountPercent(1299, 999)).toBe(0);
  });
});

describe("Variant price override resolution", () => {
  const baseProduct = { selling_price: 2999, original_price: 3799 };

  it("falls back to product base prices when variant or overrides are absent", () => {
    expect(getEffectiveVariantPrice(baseProduct)).toEqual({
      sellingPrice: 2999,
      originalPrice: 3799,
      discountPercent: 21,
    });

    expect(
      getEffectiveVariantPrice(baseProduct, {
        price_override: null,
        original_price_override: null,
      })
    ).toEqual({
      sellingPrice: 2999,
      originalPrice: 3799,
      discountPercent: 21,
    });
  });

  it("applies both price_override and original_price_override when provided", () => {
    const resolved = getEffectiveVariantPrice(baseProduct, {
      price_override: 4299,
      original_price_override: 5299,
    });

    expect(resolved).toEqual({
      sellingPrice: 4299,
      originalPrice: 5299,
      discountPercent: 19,
    });
  });

  it("omits originalPrice when variant sets price_override without original_price_override", () => {
    // Prevents showing misleading crossed-out base MRP against a different variant price
    const resolved = getEffectiveVariantPrice(baseProduct, {
      price_override: 3499,
      original_price_override: null,
    });

    expect(resolved).toEqual({
      sellingPrice: 3499,
      originalPrice: null,
      discountPercent: 0,
    });
  });

  it("suppresses originalPrice when original_price_override is less than or equal to sellingPrice", () => {
    expect(
      getEffectiveVariantPrice(baseProduct, {
        price_override: 4000,
        original_price_override: 4000,
      })
    ).toEqual({
      sellingPrice: 4000,
      originalPrice: null,
      discountPercent: 0,
    });

    expect(
      getEffectiveVariantPrice(baseProduct, {
        price_override: 4000,
        original_price_override: 3500,
      })
    ).toEqual({
      sellingPrice: 4000,
      originalPrice: null,
      discountPercent: 0,
    });
  });

  it("allows original_price_override to refine MRP while inheriting base selling_price", () => {
    const resolved = getEffectiveVariantPrice(
      { selling_price: 1500, original_price: null },
      { price_override: null, original_price_override: 2000 }
    );

    expect(resolved).toEqual({
      sellingPrice: 1500,
      originalPrice: 2000,
      discountPercent: 25,
    });
  });
});

describe("Shipping charges & free-shipping threshold boundaries", () => {
  it("charges standard shipping when discountedSubtotal is even 1 paisa below threshold", () => {
    expect(
      calculateShippingCharge({
        discountedSubtotal: 998.99,
        shippingCharge: 99,
        freeShippingThreshold: 999,
      })
    ).toBe(99);
  });

  it("grants free shipping at exact threshold boundary and above", () => {
    expect(
      calculateShippingCharge({
        discountedSubtotal: 999,
        shippingCharge: 99,
        freeShippingThreshold: 999,
      })
    ).toBe(0);

    expect(
      calculateShippingCharge({
        discountedSubtotal: 999.01,
        shippingCharge: 99,
        freeShippingThreshold: 999,
      })
    ).toBe(0);
  });

  it("returns 0 when items do not require shipping or discountedSubtotal is 0", () => {
    expect(
      calculateShippingCharge({
        discountedSubtotal: 499,
        shippingCharge: 99,
        freeShippingThreshold: 999,
        requiresShipping: false,
      })
    ).toBe(0);

    expect(
      calculateShippingCharge({
        discountedSubtotal: 0,
        shippingCharge: 99,
        freeShippingThreshold: 999,
      })
    ).toBe(0);
  });

  it("always charges shipping when freeShippingThreshold is 0 (no free tier)", () => {
    expect(
      calculateShippingCharge({
        discountedSubtotal: 5000,
        shippingCharge: 149,
        freeShippingThreshold: 0,
      })
    ).toBe(149);
  });

  it("clamps negative shipping configuration defensively to 0", () => {
    expect(
      calculateShippingCharge({
        discountedSubtotal: 500,
        shippingCharge: -25,
        freeShippingThreshold: 999,
      })
    ).toBe(0);
  });
});

describe("Tax calculation (inclusive vs exclusive)", () => {
  it("returns zero tax when disabled, 0% rate, or zero taxable amount", () => {
    expect(
      calculateTaxAmount({
        taxableAmount: 1000,
        taxConfig: { enabled: false, rate_percent: 18, inclusive: false, label: "GST" },
      })
    ).toEqual({ taxAmount: 0, addedToTotal: 0 });

    expect(
      calculateTaxAmount({
        taxableAmount: 1000,
        taxConfig: { enabled: true, rate_percent: 0, inclusive: false, label: "GST" },
      })
    ).toEqual({ taxAmount: 0, addedToTotal: 0 });

    expect(
      calculateTaxAmount({
        taxableAmount: 0,
        taxConfig: { enabled: true, rate_percent: 18, inclusive: false, label: "GST" },
      })
    ).toEqual({ taxAmount: 0, addedToTotal: 0 });
  });

  it("computes exclusive tax and adds it to the order total", () => {
    const exclusiveGst: TaxConfiguration = {
      enabled: true,
      rate_percent: 18,
      inclusive: false,
      label: "GST",
    };

    expect(calculateTaxAmount({ taxableAmount: 1000, taxConfig: exclusiveGst })).toEqual({
      taxAmount: 180,
      addedToTotal: 180,
    });

    expect(calculateTaxAmount({ taxableAmount: 1199, taxConfig: exclusiveGst })).toEqual({
      taxAmount: 215.82,
      addedToTotal: 215.82,
    });
  });

  it("extracts embedded inclusive tax without adding extra charges to total", () => {
    const inclusiveGst: TaxConfiguration = {
      enabled: true,
      rate_percent: 18,
      inclusive: true,
      label: "GST (Included)",
    };

    expect(calculateTaxAmount({ taxableAmount: 1180, taxConfig: inclusiveGst })).toEqual({
      taxAmount: 180,
      addedToTotal: 0,
    });

    // 1299 - (1299 / 1.18) = 198.15254... -> 198.15
    expect(calculateTaxAmount({ taxableAmount: 1299, taxConfig: inclusiveGst })).toEqual({
      taxAmount: 198.15,
      addedToTotal: 0,
    });

    expect(
      calculateTaxAmount({
        taxableAmount: 105,
        taxConfig: { enabled: true, rate_percent: 5, inclusive: true, label: "GST" },
      })
    ).toEqual({
      taxAmount: 5,
      addedToTotal: 0,
    });
  });
});

describe("Full calculateOrderTotals scenarios", () => {
  const inclusiveGst: TaxConfiguration = {
    enabled: true,
    rate_percent: 18,
    inclusive: true,
    label: "GST (Included)",
  };
  const exclusiveGst: TaxConfiguration = {
    enabled: true,
    rate_percent: 18,
    inclusive: false,
    label: "GST",
  };

  it("calculates multi-item cart below free-shipping threshold with inclusive GST", () => {
    const result = calculateOrderTotals({
      items: [
        { unitPrice: 299.5, quantity: 2 }, // 599.00
        { unitPrice: 149.75, quantity: 1 }, // 149.75
      ],
      shippingCharge: 99,
      freeShippingThreshold: 999,
      taxConfig: inclusiveGst,
    });

    expect(result.subtotal).toBe(748.75);
    expect(result.discountAmount).toBe(0);
    expect(result.discountedSubtotal).toBe(748.75);
    expect(result.shippingCharge).toBe(99);
    expect(result.taxAddedToTotal).toBe(0);
    expect(result.taxAmount).toBe(114.22); // 748.75 - 748.75/1.18
    expect(result.totalAmount).toBe(847.75);
    expect(result.qualifiesForFreeShipping).toBe(false);
    expect(result.amountUntilFreeShipping).toBe(250.25);
  });

  it("applies shipping when coupon discount drops subtotal below free-shipping threshold", () => {
    const result = calculateOrderTotals({
      items: [{ unitPrice: 1050, quantity: 1 }],
      discountAmount: 100, // discountedSubtotal = 950 (< 999)
      shippingCharge: 99,
      freeShippingThreshold: 999,
      taxConfig: inclusiveGst,
    });

    expect(result.subtotal).toBe(1050);
    expect(result.discountAmount).toBe(100);
    expect(result.discountedSubtotal).toBe(950);
    expect(result.shippingCharge).toBe(99);
    expect(result.totalAmount).toBe(1049);
    expect(result.qualifiesForFreeShipping).toBe(false);
    expect(result.amountUntilFreeShipping).toBe(49);
  });

  it("preserves free shipping when discounted subtotal lands exactly on threshold", () => {
    const result = calculateOrderTotals({
      items: [{ unitPrice: 1099, quantity: 1 }],
      discountAmount: 100, // discountedSubtotal = 999 (== 999)
      shippingCharge: 99,
      freeShippingThreshold: 999,
      taxConfig: exclusiveGst,
    });

    expect(result.discountedSubtotal).toBe(999);
    expect(result.shippingCharge).toBe(0);
    expect(result.taxAmount).toBe(179.82);
    expect(result.taxAddedToTotal).toBe(179.82);
    expect(result.totalAmount).toBe(1178.82);
    expect(result.qualifiesForFreeShipping).toBe(true);
    expect(result.amountUntilFreeShipping).toBe(0);
  });

  it("clamps discount exceeding subtotal and never produces negative totals", () => {
    const result = calculateOrderTotals({
      items: [{ unitPrice: 250, quantity: 1 }],
      discountAmount: 500,
      shippingCharge: 99,
      freeShippingThreshold: 999,
      taxConfig: exclusiveGst,
    });

    expect(result.subtotal).toBe(250);
    expect(result.discountAmount).toBe(250);
    expect(result.discountedSubtotal).toBe(0);
    expect(result.shippingCharge).toBe(0);
    expect(result.taxAmount).toBe(0);
    expect(result.totalAmount).toBe(0);
  });

  it("handles non-shippable digital carts and mixed physical+digital carts properly", () => {
    const digitalOnly = calculateOrderTotals({
      items: [{ unitPrice: 299, quantity: 1, requiresShipping: false }],
      shippingCharge: 99,
      freeShippingThreshold: 999,
      taxConfig: inclusiveGst,
    });

    expect(digitalOnly.shippingCharge).toBe(0);
    expect(digitalOnly.qualifiesForFreeShipping).toBe(true);
    expect(digitalOnly.amountUntilFreeShipping).toBe(0);
    expect(digitalOnly.totalAmount).toBe(299);

    const mixedCart = calculateOrderTotals({
      items: [
        { unitPrice: 299, quantity: 1, requiresShipping: false },
        { unitPrice: 300, quantity: 1, requiresShipping: true },
      ],
      shippingCharge: 99,
      freeShippingThreshold: 999,
      taxConfig: inclusiveGst,
    });

    expect(mixedCart.shippingCharge).toBe(99);
    expect(mixedCart.qualifiesForFreeShipping).toBe(false);
    expect(mixedCart.totalAmount).toBe(698);
  });

  it("handles empty carts cleanly", () => {
    const empty = calculateOrderTotals({
      items: [],
      shippingCharge: 99,
      freeShippingThreshold: 999,
      taxConfig: exclusiveGst,
    });

    expect(empty.subtotal).toBe(0);
    expect(empty.discountAmount).toBe(0);
    expect(empty.shippingCharge).toBe(0);
    expect(empty.taxAmount).toBe(0);
    expect(empty.totalAmount).toBe(0);
  });
});

describe("Partial COD minimum advance split", () => {
  it("defaults to ₹150 upfront online advance and computes remaining balance on delivery", () => {
    expect(DEFAULT_COD_MIN_ADVANCE_AMOUNT).toBe(150);

    const split = calculateCodAdvanceSplit({
      totalAmount: 1299,
      minAdvanceConfig: DEFAULT_COD_MIN_ADVANCE_AMOUNT,
    });

    expect(split).toEqual({
      requiredMinAdvance: 150,
      advanceAmount: 150,
      balanceOnDelivery: 1149,
      requiresOnlineAdvance: true,
      isValid: true,
    });
  });

  it("allows customer to pay more than the ₹150 minimum upfront up to the full total", () => {
    const split = calculateCodAdvanceSplit({
      totalAmount: 1299.5,
      minAdvanceConfig: 150,
      requestedAdvance: 500.25,
    });

    expect(split.isValid).toBe(true);
    expect(split.advanceAmount).toBe(500.25);
    expect(split.balanceOnDelivery).toBe(799.25);

    const fullUpfront = calculateCodAdvanceSplit({
      totalAmount: 1299,
      minAdvanceConfig: 150,
      requestedAdvance: 1299,
    });
    expect(fullUpfront.isValid).toBe(true);
    expect(fullUpfront.balanceOnDelivery).toBe(0);
  });

  it("rejects requested advance below ₹150 or exceeding order total", () => {
    const tooLow = calculateCodAdvanceSplit({
      totalAmount: 1299,
      minAdvanceConfig: 150,
      requestedAdvance: 149.99,
    });
    expect(tooLow.isValid).toBe(false);
    expect(tooLow.errorMessage).toMatch(/150/);

    const tooHigh = calculateCodAdvanceSplit({
      totalAmount: 500,
      minAdvanceConfig: 150,
      requestedAdvance: 501,
    });
    expect(tooHigh.isValid).toBe(false);
    expect(tooHigh.errorMessage).toMatch(/exceed/i);
  });

  it("clamps required minimum advance to the order total when order is below ₹150", () => {
    const smallOrder = calculateCodAdvanceSplit({
      totalAmount: 120,
      minAdvanceConfig: 150,
    });
    expect(smallOrder.isValid).toBe(true);
    expect(smallOrder.requiredMinAdvance).toBe(120);
    expect(smallOrder.advanceAmount).toBe(120);
    expect(smallOrder.balanceOnDelivery).toBe(0);

    const smallOrderTooLow = calculateCodAdvanceSplit({
      totalAmount: 120,
      minAdvanceConfig: 150,
      requestedAdvance: 100,
    });
    expect(smallOrderTooLow.isValid).toBe(false);
  });

  it("supports classic zero-advance COD when minAdvanceConfig is 0 or null", () => {
    expect(
      calculateCodAdvanceSplit({ totalAmount: 999, minAdvanceConfig: 0 })
    ).toEqual({
      requiredMinAdvance: 0,
      advanceAmount: 0,
      balanceOnDelivery: 999,
      requiresOnlineAdvance: false,
      isValid: true,
    });

    expect(
      calculateCodAdvanceSplit({ totalAmount: 999, minAdvanceConfig: null })
    ).toEqual({
      requiredMinAdvance: 0,
      advanceAmount: 0,
      balanceOnDelivery: 999,
      requiresOnlineAdvance: false,
      isValid: true,
    });
  });
});

describe("Currency formatting", () => {
  it("formats INR and USD amounts cleanly with smart decimal display", () => {
    expect(formatCurrency(1299)).toContain("1,299");
    expect(formatCurrency(1299)).not.toContain(".00");
    expect(formatCurrency(1299.5)).toContain("1,299.50");
    expect(formatCurrency(1299, "INR", { alwaysShowDecimals: true })).toContain("1,299.00");
    expect(formatCurrency(49.99, "USD")).toBe("$49.99");
    expect(formatCurrency(NaN, "INR")).toContain("0");
  }, 15_000);
});
