import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  addMoney,
  calculateAverageOrderValue,
  calculateCouponDiscount,
  calculateOrderTotals,
  calculateRealizedRevenue,
  canCustomerCancelOrder,
  canTransitionOrderStatus,
  checkoutSchema,
  createAttributesFingerprint,
  findDuplicateVariants,
  formatCurrency,
  generateUniqueSlugCandidate,
  generateVariantSku,
  getEffectiveVariantPrice,
  getStoreUrl,
  getVariantStockStatus,
  isOrderRevenueEligible,
  isValidSlug,
  multiplyMoney,
  shouldRestoreStockOnTransition,
  slugify,
  subtractMoney,
  validateCoupon,
  validateInventoryAdjustment,
  type Coupon,
  type TypedSupabaseClient,
} from "../index";
import {
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from "../payments";
import { sendOrderConfirmationNotification } from "../notifications";

// Compile-time verification that Supabase PostgREST queries resolve concrete types (never `never`)
export function _typecheckSupabaseQueries(client: TypedSupabaseClient) {
  const q1 = client
    .from("products")
    .insert({
      category_id: "10000000-0000-4000-8000-000000000001",
      name: "Test Tee",
      slug: "test-tee",
      selling_price: 1299,
      sku: "FFH-TEST-001",
    })
    .select("*")
    .single();

  const q2 = client
    .from("public_products")
    .select("*, categories(*), product_variants(*), product_images(*)")
    .eq("product_status", "published");

  const q3 = client
    .from("store_settings")
    .update({ store_name: "Famous Fashion Hub", shipping_charge: 49 })
    .eq("singleton_key", true);

  const q4 = client.rpc("place_order_transactional", {
    p_user_id: "00000000-0000-4000-8000-000000000001",
    p_shipping_address: {
      full_name: "Asha Rao",
      phone: "+919876543210",
      address_line_1: "42 Indiranagar",
      city: "Bengaluru",
      state: "Karnataka",
      postal_code: "560038",
      country: "India",
    },
    p_payment_method: "cod",
    p_idempotency_key: "idem-12345678",
  });

  const q5 = client.rpc("update_order_status_transactional", {
    p_order_id: "00000000-0000-4000-8000-000000000002",
    p_new_status: "confirmed",
    p_note: "Confirmed by owner",
  });

  const q6 = client.rpc("adjust_inventory_transactional", {
    p_variant_id: "00000000-0000-4000-8000-000000000003",
    p_adjustment: 10,
    p_reason: "Restock shipment #44",
  });

  return { q1, q2, q3, q4, q5, q6 };
}

describe("@spread/shared domain pricing", () => {
  it("avoids floating-point drift in currency operations", () => {
    expect(addMoney(0.1, 0.2)).toBe(0.3);
    expect(subtractMoney(1000, 0.01)).toBe(999.99);
    expect(multiplyMoney(199.95, 3)).toBe(599.85);
  });

  it("computes effective variant price overrides and discount percent", () => {
    const resolved = getEffectiveVariantPrice(
      { selling_price: 2999, original_price: 3799 },
      { price_override: 4299, original_price_override: 5299 }
    );
    expect(resolved.sellingPrice).toBe(4299);
    expect(resolved.originalPrice).toBe(5299);
    expect(resolved.discountPercent).toBe(19);
  });

  it("computes order totals with inclusive GST and free shipping threshold", () => {
    const belowThreshold = calculateOrderTotals({
      items: [{ unitPrice: 499, quantity: 1 }],
      shippingCharge: 99,
      freeShippingThreshold: 999,
      taxConfig: { enabled: true, rate_percent: 18, inclusive: true, label: "GST" },
    });
    expect(belowThreshold.subtotal).toBe(499);
    expect(belowThreshold.shippingCharge).toBe(99);
    expect(belowThreshold.totalAmount).toBe(598);
    expect(belowThreshold.qualifiesForFreeShipping).toBe(false);
    expect(belowThreshold.amountUntilFreeShipping).toBe(500);

    const aboveThreshold = calculateOrderTotals({
      items: [{ unitPrice: 1299, quantity: 1 }],
      discountAmount: 100,
      shippingCharge: 99,
      freeShippingThreshold: 999,
      taxConfig: { enabled: true, rate_percent: 18, inclusive: false, label: "GST" },
    });
    expect(aboveThreshold.discountedSubtotal).toBe(1199);
    expect(aboveThreshold.shippingCharge).toBe(0);
    expect(aboveThreshold.taxAmount).toBe(215.82);
    expect(aboveThreshold.totalAmount).toBe(1414.82);
    expect(formatCurrency(1299)).toContain("1,299");
  });
});

describe("@spread/shared coupons", () => {
  const sampleCoupon: Coupon = {
    id: "50000000-0000-4000-8000-000000000001",
    code: "WELCOME10",
    discount_type: "percentage",
    discount_value: 10,
    minimum_purchase: 799,
    maximum_discount: 500,
    start_at: "2025-01-01T00:00:00Z",
    expires_at: "2030-01-01T00:00:00Z",
    usage_limit: 100,
    usage_count: 10,
    per_customer_limit: 1,
    is_active: true,
    created_at: "2025-01-01T00:00:00Z",
    updated_at: "2025-01-01T00:00:00Z",
  };

  it("caps percentage discounts at maximum_discount", () => {
    expect(calculateCouponDiscount(sampleCoupon, 8000)).toBe(500);
    expect(calculateCouponDiscount(sampleCoupon, 1500)).toBe(150);
  });

  it("enforces minimum purchase and per-customer limit", () => {
    const tooLow = validateCoupon({
      coupon: sampleCoupon,
      subtotal: 500,
      now: new Date("2026-06-01T00:00:00Z"),
    });
    expect(tooLow.valid).toBe(false);

    const alreadyUsed = validateCoupon({
      coupon: sampleCoupon,
      subtotal: 1500,
      customerRedemptionCount: 1,
      now: new Date("2026-06-01T00:00:00Z"),
    });
    expect(alreadyUsed.valid).toBe(false);

    const ok = validateCoupon({
      coupon: sampleCoupon,
      subtotal: 1500,
      customerRedemptionCount: 0,
      now: new Date("2026-06-01T00:00:00Z"),
    });
    expect(ok.valid).toBe(true);
    if (ok.valid) expect(ok.discountAmount).toBe(150);
  });
});

describe("@spread/shared inventory & slugs", () => {
  it("produces canonical fingerprints independent of attribute key order", () => {
    const fp1 = createAttributesFingerprint({ Size: "M", Color: "Obsidian Black" });
    const fp2 = createAttributesFingerprint({ color: " obsidian black ", size: "m" });
    expect(fp1).toBe("color=obsidian black|size=m");
    expect(fp1).toBe(fp2);
  });

  it("detects duplicate SKUs and attribute fingerprints", () => {
    const dupes = findDuplicateVariants([
      { sku: "FFH-1", attributes: { Color: "Black", Size: "M" } },
      { sku: "ffh-1", attributes: { size: "m", color: "black" } },
    ]);
    expect(dupes.duplicateSkus).toEqual(["FFH-1"]);
    expect(dupes.duplicateFingerprints).toEqual(["color=black|size=m"]);
  });

  it("generates SKUs, stock statuses, and prevents negative stock adjustments", () => {
    expect(generateVariantSku("FFH-TEE", { Color: "Black", Size: "XL" })).toBe(
      "FFH-TEE-BLACK-XL"
    );
    expect(getVariantStockStatus({ stockQuantity: 0 })).toBe("out_of_stock");
    expect(getVariantStockStatus({ stockQuantity: 3, lowStockThreshold: 5 })).toBe("low_stock");
    expect(getVariantStockStatus({ stockQuantity: 12, lowStockThreshold: 5 })).toBe("in_stock");
    expect(validateInventoryAdjustment(3, -5, "Damaged").valid).toBe(false);
    expect(validateInventoryAdjustment(3, -2, "Damaged")).toEqual({ valid: true, newStock: 1 });
  });

  it("slugifies and resolves unique candidates", () => {
    expect(slugify("Home & Living — Café Set!")).toBe("home-living-cafe-set");
    expect(isValidSlug("home-living-cafe-set")).toBe(true);
    expect(
      generateUniqueSlugCandidate("Classic Tee", ["classic-tee", "classic-tee-2"])
    ).toBe("classic-tee-3");
  });
});

describe("@spread/shared orders state machine & revenue", () => {
  it("enforces strict order status transitions", () => {
    expect(canTransitionOrderStatus("pending", "confirmed")).toBe(true);
    expect(canTransitionOrderStatus("pending", "delivered")).toBe(false);
    expect(canTransitionOrderStatus("shipped", "cancelled")).toBe(false);
    expect(canTransitionOrderStatus("shipped", "delivered")).toBe(true);
    expect(canTransitionOrderStatus("delivered", "cancelled")).toBe(false);
    expect(canCustomerCancelOrder("confirmed")).toBe(true);
    expect(canCustomerCancelOrder("packed")).toBe(false);
    expect(shouldRestoreStockOnTransition("confirmed", "cancelled", null)).toBe(true);
    expect(
      shouldRestoreStockOnTransition("confirmed", "cancelled", "2026-12-11T00:00:00Z")
    ).toBe(false);
  });

  it("calculates realized revenue and AOV accurately", () => {
    const orders = [
      { order_status: "confirmed" as const, payment_method: "razorpay" as const, payment_status: "paid" as const, total_amount: 2000 },
      { order_status: "delivered" as const, payment_method: "cod" as const, payment_status: "unpaid" as const, total_amount: 1000 },
      { order_status: "cancelled" as const, payment_method: "razorpay" as const, payment_status: "paid" as const, total_amount: 5000 },
      { order_status: "pending" as const, payment_method: "razorpay" as const, payment_status: "pending" as const, total_amount: 3000 },
    ];
    expect(isOrderRevenueEligible(orders[0]!)).toBe(true);
    expect(isOrderRevenueEligible(orders[1]!)).toBe(true);
    expect(isOrderRevenueEligible(orders[2]!)).toBe(false);
    expect(isOrderRevenueEligible(orders[3]!)).toBe(false);
    expect(calculateRealizedRevenue(orders)).toBe(3000);
    expect(calculateAverageOrderValue(orders)).toBe(1500);
  });
});

describe("@spread/shared Razorpay HMAC & notifications", () => {
  it("verifies Razorpay payment and webhook signatures securely", () => {
    const secret = "rzp_test_secret_12345";
    const orderId = "order_ABC123";
    const paymentId = "pay_XYZ789";
    const validSig = createHmac("sha256", secret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
        secret,
      })
    ).toBe(true);

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: "0".repeat(64),
        secret,
      })
    ).toBe(false);

    const rawBody = JSON.stringify({ event: "payment.captured", payload: {} });
    const webhookSig = createHmac("sha256", secret).update(rawBody).digest("hex");

    expect(
      verifyRazorpayWebhookSignature({ rawBody, signature: webhookSig, secret })
    ).toBe(true);
    expect(
      verifyRazorpayWebhookSignature({ rawBody: rawBody + " ", signature: webhookSig, secret })
    ).toBe(false);
  });

  it("reports honestly when email notifications are unconfigured", async () => {
    const result = await sendOrderConfirmationNotification({
      orderNumber: "FFH-20261211-01001",
      customerName: "Asha Rao",
      customerEmail: "asha@example.com",
      totalAmount: 1299,
      paymentMethod: "cod",
    });
    expect(result.sent).toBe(false);
    expect(result.provider).toBe("none");
    expect(result.reason).toBeTruthy();
  });
});

describe("@spread/shared production URL resolution & guest checkout schema", () => {
  it("resolves https://famousfashionhub.in in production and never leaks localhost on Vercel prod", () => {
    const prevStoreUrl = process.env.NEXT_PUBLIC_STORE_URL;
    const prevNodeEnv = process.env.NODE_ENV;
    const prevVercel = process.env.VERCEL;
    const prevVercelEnv = process.env.VERCEL_ENV;
    const prevVercelUrl = process.env.VERCEL_URL;

    try {
      // Production without explicit env var -> https://famousfashionhub.in
      delete process.env.NEXT_PUBLIC_STORE_URL;
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.VERCEL;
      delete process.env.VERCEL_ENV;
      delete process.env.VERCEL_URL;
      expect(getStoreUrl()).toBe("https://famousfashionhub.in");

      // Vercel production with accidental localhost env -> blocked, uses https://famousfashionhub.in
      process.env.NEXT_PUBLIC_STORE_URL = "http://localhost:3000";
      process.env.VERCEL = "1";
      process.env.VERCEL_ENV = "production";
      expect(getStoreUrl()).toBe("https://famousfashionhub.in");

      // Explicit production domain -> normalized without trailing slash
      process.env.NEXT_PUBLIC_STORE_URL = "https://famousfashionhub.in/";
      expect(getStoreUrl()).toBe("https://famousfashionhub.in");

      // Local development without env -> http://localhost:3000
      delete process.env.NEXT_PUBLIC_STORE_URL;
      (process.env as Record<string, string | undefined>).NODE_ENV = "development";
      delete process.env.VERCEL;
      delete process.env.VERCEL_ENV;
      expect(getStoreUrl()).toBe("http://localhost:3000");
    } finally {
      if (prevStoreUrl === undefined) delete process.env.NEXT_PUBLIC_STORE_URL;
      else process.env.NEXT_PUBLIC_STORE_URL = prevStoreUrl;
      (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = prevVercelEnv;
      if (prevVercelUrl === undefined) delete process.env.VERCEL_URL;
      else process.env.VERCEL_URL = prevVercelUrl;
    }
  });

  it("validates guest_email cleanly on checkoutSchema", () => {
    const validGuest = checkoutSchema.safeParse({
      guest_email: "Shopper@Example.com",
      payment_method: "cod",
      idempotency_key: "chk_1234567890",
      shipping_address: {
        full_name: "Asha Rao",
        phone: "9876543210",
        address_line_1: "12 MG Road",
        city: "Bengaluru",
        state: "Karnataka",
        postal_code: "560001",
        country: "India",
      },
      items: [{ variant_id: "11111111-1111-4111-8111-111111111111", quantity: 1 }],
    });
    expect(validGuest.success).toBe(true);
    if (validGuest.success) {
      expect(validGuest.data.guest_email).toBe("shopper@example.com");
    }

    const invalidGuest = checkoutSchema.safeParse({
      guest_email: "not-an-email",
      payment_method: "razorpay",
      idempotency_key: "chk_1234567890",
      shipping_address: {
        full_name: "Asha Rao",
        phone: "9876543210",
        address_line_1: "12 MG Road",
        city: "Bengaluru",
        state: "Karnataka",
        postal_code: "560001",
        country: "India",
      },
    });
    expect(invalidGuest.success).toBe(false);
  });
});
