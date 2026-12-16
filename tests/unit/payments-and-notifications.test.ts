import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRazorpayOrder,
  fetchRazorpayOrderPayments,
  getPublicRazorpayKeyId,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from "@spread/shared/payments";
import {
  extractAttributeKeys,
  formatPhoneForRazorpay,
  getValuesForAttribute,
} from "@spread/shared/domain";
import { shippingAddressSnapshotSchema } from "@spread/shared/schemas";
import {
  sendEmailNotification,
  sendLowStockOwnerAlert,
  sendOrderConfirmationNotification,
  sendOrderDeliveredNotification,
  sendOrderShippedNotification,
  sendPaymentConfirmationNotification,
} from "@spread/shared/notifications";
import {
  isEmailConfigured,
  isRazorpayConfigured,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
} from "@spread/shared/env";

const ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "EMAIL_PROVIDER",
  "EMAIL_PROVIDER_API_KEY",
  "EMAIL_FROM_ADDRESS",
  "OWNER_ALERT_EMAIL",
] as const;

let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  savedEnv = {};
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
});

describe("Razorpay HMAC-SHA256 payment signature verification", () => {
  const secret = "rzp_test_super_secret_987654321";
  const razorpayOrderId = "order_P9kX2aBcDeFgHi";
  const razorpayPaymentId = "pay_Q8mY3zYxWvUtSr";

  function signPayment(orderId: string, paymentId: string, keySecret = secret): string {
    return createHmac("sha256", keySecret)
      .update(`${orderId}|${paymentId}`, "utf8")
      .digest("hex");
  }

  it("verifies a valid HMAC-SHA256 payment signature (lowercase and uppercase hex)", () => {
    const validSignature = signPayment(razorpayOrderId, razorpayPaymentId);

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: validSignature,
        secret,
      })
    ).toBe(true);

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: validSignature.toUpperCase(),
        secret,
      })
    ).toBe(true);
  });

  it("rejects tampered signatures, altered IDs, and wrong secrets", () => {
    const validSignature = signPayment(razorpayOrderId, razorpayPaymentId);
    const flippedFirstChar = (validSignature[0] === "a" ? "b" : "a") + validSignature.slice(1);

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: flippedFirstChar,
        secret,
      })
    ).toBe(false);

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: `${razorpayOrderId}x`,
        razorpayPaymentId,
        razorpaySignature: validSignature,
        secret,
      })
    ).toBe(false);

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId: "pay_tampered",
        razorpaySignature: validSignature,
        secret,
      })
    ).toBe(false);

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: validSignature,
        secret: "wrong_secret_key",
      })
    ).toBe(false);
  });

  it("safely returns false (never throws) for wrong-length, non-hex, or empty signatures", () => {
    const validSignature = signPayment(razorpayOrderId, razorpayPaymentId);

    // Truncated signature (would crash timingSafeEqual without length guard)
    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: validSignature.slice(0, 32),
        secret,
      })
    ).toBe(false);

    // Oversized signature
    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: `${validSignature}ff`,
        secret,
      })
    ).toBe(false);

    // Odd-length hex
    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: validSignature.slice(0, 63),
        secret,
      })
    ).toBe(false);

    // Exact 64 chars but non-hex characters
    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: "z".repeat(64),
        secret,
      })
    ).toBe(false);

    // Empty inputs
    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: "",
        razorpayPaymentId,
        razorpaySignature: validSignature,
        secret,
      })
    ).toBe(false);

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: "",
        secret,
      })
    ).toBe(false);
  });

  it("falls back to process.env.RAZORPAY_KEY_SECRET when explicit secret is omitted", () => {
    process.env.RAZORPAY_KEY_SECRET = secret;
    const validSignature = signPayment(razorpayOrderId, razorpayPaymentId);

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: validSignature,
      })
    ).toBe(true);

    delete process.env.RAZORPAY_KEY_SECRET;
    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: validSignature,
      })
    ).toBe(false);
  });
});

describe("Razorpay HMAC-SHA256 webhook signature verification", () => {
  const webhookSecret = "whsec_ffh_production_test_12345";
  const rawBody = JSON.stringify({
    event: "payment.captured",
    payload: {
      payment: {
        entity: {
          id: "pay_WebhookTest001",
          order_id: "order_WebhookTest001",
          amount: 129900,
          currency: "INR",
        },
      },
    },
  });

  it("verifies valid webhook HMAC-SHA256 signatures and rejects any payload tampering", () => {
    const validSig = createHmac("sha256", webhookSecret).update(rawBody, "utf8").digest("hex");

    expect(
      verifyRazorpayWebhookSignature({ rawBody, signature: validSig, secret: webhookSecret })
    ).toBe(true);

    // Modifying a single character in rawBody must fail verification
    expect(
      verifyRazorpayWebhookSignature({
        rawBody: rawBody.replace("129900", "129901"),
        signature: validSig,
        secret: webhookSecret,
      })
    ).toBe(false);

    expect(
      verifyRazorpayWebhookSignature({
        rawBody: `${rawBody} `,
        signature: validSig,
        secret: webhookSecret,
      })
    ).toBe(false);

    // Wrong length or empty signature returns false cleanly
    expect(
      verifyRazorpayWebhookSignature({
        rawBody,
        signature: "short",
        secret: webhookSecret,
      })
    ).toBe(false);

    expect(
      verifyRazorpayWebhookSignature({
        rawBody: "",
        signature: validSig,
        secret: webhookSecret,
      })
    ).toBe(false);
  });

  it("uses process.env.RAZORPAY_WEBHOOK_SECRET when secret is not explicitly passed", () => {
    process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
    const validSig = createHmac("sha256", webhookSecret).update(rawBody, "utf8").digest("hex");

    expect(verifyRazorpayWebhookSignature({ rawBody, signature: validSig })).toBe(true);
  });
});

describe("Razorpay REST order creation & public key exposure guards", () => {
  it("hides public Razorpay key ID when server credentials are missing or incomplete", () => {
    expect(getPublicRazorpayKeyId()).toBeNull();

    process.env.RAZORPAY_KEY_ID = "rzp_test_only_id";
    expect(getPublicRazorpayKeyId()).toBeNull();

    process.env.RAZORPAY_KEY_SECRET = "rzp_test_secret";
    expect(getPublicRazorpayKeyId()).toBe("rzp_test_only_id");
  });

  it("rejects unconfigured or non-positive order creation and sends integer paise when configured", async () => {
    await expect(
      createRazorpayOrder({ amount: 1299, receipt: "FFH-20261211-01001" })
    ).rejects.toThrow(/not configured/i);

    await expect(
      createRazorpayOrder({
        amount: 0,
        receipt: "FFH-20261211-01001",
        credentials: { keyId: "rzp_test_1", keySecret: "secret_1" },
      })
    ).rejects.toThrow(/greater than zero/i);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "order_Created001",
        entity: "order",
        amount: 129950,
        amount_paid: 0,
        amount_due: 129950,
        currency: "INR",
        receipt: "FFH-20261211-01001",
        status: "created",
        attempts: 0,
        notes: {},
        created_at: 1733900000,
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const created = await createRazorpayOrder({
      amount: 1299.5,
      currency: "inr",
      receipt: "FFH-20261211-01001",
      credentials: { keyId: "rzp_test_id", keySecret: "rzp_test_sec" },
    });

    expect(created.id).toBe("order_Created001");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const parsedBody = JSON.parse(String(init.body)) as { amount: number; currency: string };
    expect(parsedBody.amount).toBe(129950);
    expect(parsedBody.currency).toBe("INR");
  });
});

describe("NotificationService honest delivery reporting", () => {
  const sampleOrderPayload = {
    orderNumber: "FFH-20261211-01001",
    customerName: "Asha Rao",
    customerEmail: "asha@example.com",
    totalAmount: 1299,
    paymentMethod: "cod" as const,
  };

  it("honestly returns { sent: false, provider: 'none' } across all notification types when EMAIL_PROVIDER_API_KEY is missing", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});

    const orderConf = await sendOrderConfirmationNotification(sampleOrderPayload);
    expect(orderConf.sent).toBe(false);
    expect(orderConf.provider).toBe("none");
    expect(orderConf.reason).toMatch(/EMAIL_PROVIDER_API_KEY/i);

    const paymentConf = await sendPaymentConfirmationNotification({
      ...sampleOrderPayload,
      paymentMethod: "razorpay",
    });
    expect(paymentConf.sent).toBe(false);
    expect(paymentConf.provider).toBe("none");

    const shipped = await sendOrderShippedNotification({
      ...sampleOrderPayload,
      courierName: "BlueDart",
      trackingNumber: "BD998877",
    });
    expect(shipped.sent).toBe(false);
    expect(shipped.provider).toBe("none");

    const delivered = await sendOrderDeliveredNotification(sampleOrderPayload);
    expect(delivered.sent).toBe(false);
    expect(delivered.provider).toBe("none");

    const lowStockNoEmail = await sendLowStockOwnerAlert({
      productName: "Supima Tee",
      variantTitle: "Black / M",
      sku: "FFH-CLO-TEE-BLK-M",
      currentStock: 2,
      lowStockThreshold: 5,
    });
    expect(lowStockNoEmail.sent).toBe(false);
    expect(lowStockNoEmail.provider).toBe("none");
    expect(lowStockNoEmail.reason).toMatch(/OWNER_ALERT_EMAIL/i);

    const lowStockWithEmailButNoKey = await sendLowStockOwnerAlert({
      productName: "Supima Tee",
      variantTitle: "Black / M",
      sku: "FFH-CLO-TEE-BLK-M",
      currentStock: 2,
      lowStockThreshold: 5,
      ownerEmail: "owner@famousfashionhub.com",
    });
    expect(lowStockWithEmailButNoKey.sent).toBe(false);
    expect(lowStockWithEmailButNoKey.provider).toBe("none");
  });

  it("honestly reports failure on unsupported provider or Resend HTTP errors, and escapes HTML when dispatching", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env.EMAIL_PROVIDER_API_KEY = "re_test_key_12345";
    process.env.EMAIL_FROM_ADDRESS = "Famous Fashion Hub <orders@famousfashionhub.com>";
    process.env.EMAIL_PROVIDER = "unsupported_smtp";

    const unsupported = await sendEmailNotification({
      to: "asha@example.com",
      subject: "Test",
      html: "<p>Hi</p>",
      text: "Hi",
    });
    expect(unsupported.sent).toBe(false);
    expect(unsupported.provider).toBe("none");

    // Switch back to resend & verify successful dispatch + HTML escaping
    process.env.EMAIL_PROVIDER = "resend";
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "email_msg_001" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const delivered = await sendOrderConfirmationNotification({
      ...sampleOrderPayload,
      customerName: `<script>alert("xss")</script>`,
    });
    expect(delivered).toEqual({
      sent: true,
      provider: "resend",
      messageId: "email_msg_001",
    });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as { html: string };
    expect(body.html).not.toContain("<script>");
    expect(body.html).toContain("&lt;script&gt;");

    // Verify Partial COD payment confirmation includes advance and balance split
    const partialCodEmail = await sendPaymentConfirmationNotification({
      ...sampleOrderPayload,
      paymentMethod: "cod",
      totalAmount: 1299,
      codAdvanceAmount: 150,
      codBalanceAmount: 1149,
    });
    expect(partialCodEmail.sent).toBe(true);
    const [, partialInit] = mockFetch.mock.calls[1] as [string, RequestInit];
    const partialBody = JSON.parse(String(partialInit.body)) as {
      subject: string;
      html: string;
      text: string;
    };
    expect(partialBody.subject).toMatch(/COD advance/i);
    expect(partialBody.html).toContain("150");
    expect(partialBody.html).toContain("1,149");
    expect(partialBody.text).toContain("150");
    expect(partialBody.text).toContain("1,149");

    // Verify Resend API 500 error returns sent: false honestly
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
        text: async () => "Provider outage",
      })
    );
    const failed = await sendOrderDeliveredNotification(sampleOrderPayload);
    expect(failed.sent).toBe(false);
    expect(failed.provider).toBe("resend");
    expect(failed.reason).toContain("500");
  });
});

describe("Environment configuration placeholder detection", () => {
  it("treats placeholder markers as unconfigured rather than valid credentials", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://your-project-ref.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "your-supabase-anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "your-supabase-service-role-key";
    process.env.EMAIL_PROVIDER_API_KEY = "";
    process.env.EMAIL_FROM_ADDRESS = "orders@famousfashionhub.com";

    expect(isSupabaseConfigured()).toBe(false);
    expect(isSupabaseAdminConfigured()).toBe(false);
    expect(isRazorpayConfigured()).toBe(false);
    expect(isEmailConfigured()).toBe(false);
  });

  it("normalizes Razorpay checkout phone numbers and rejects digitless punctuation", () => {
    expect(formatPhoneForRazorpay("98765 43210")).toBe("+919876543210");
    expect(formatPhoneForRazorpay("+91 98765-43210")).toBe("+919876543210");
    expect(formatPhoneForRazorpay("---")).toBe("");

    const badAddress = shippingAddressSnapshotSchema.safeParse({
      full_name: "Test Shopper",
      phone: "-------",
      address_line_1: "123 Market Road",
      city: "Bengaluru",
      state: "Karnataka",
      postal_code: "560001",
      country: "India",
    });
    expect(badAddress.success).toBe(false);

    const goodAddress = shippingAddressSnapshotSchema.safeParse({
      full_name: "Test Shopper",
      phone: "+91 98765 43210",
      address_line_1: "123 Market Road",
      city: "Bengaluru",
      state: "Karnataka",
      postal_code: "560001",
      country: "India",
    });
    expect(goodAddress.success).toBe(true);
  });

  it("fetches Razorpay order payments with Basic auth for reconciliation", async () => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_demo";
    process.env.RAZORPAY_KEY_SECRET = "rzp_secret_demo";

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          {
            id: "pay_reconciled_1",
            order_id: "order_reconciled_1",
            amount: 149900,
            currency: "INR",
            status: "captured",
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const items = await fetchRazorpayOrderPayments("order_reconciled_1");
    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe("pay_reconciled_1");
    expect(items[0]?.status).toBe("captured");

    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.razorpay.com/v1/orders/order_reconciled_1/payments");
    const expectedAuth = Buffer.from("rzp_test_demo:rzp_secret_demo", "utf8").toString("base64");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${expectedAuth}`);
  });

  it("extracts variant attribute keys and distinct values cleanly", () => {
    const sampleVariants = [
      { attributes: { Size: "M", Color: "Royal Blue" } },
      { attributes: { Size: "L", Color: "Ivory" } },
    ] as Parameters<typeof extractAttributeKeys>[0];

    expect(extractAttributeKeys(sampleVariants)).toEqual(["Size", "Color"]);
    expect(getValuesForAttribute(sampleVariants, "Size")).toEqual(["M", "L"]);
  });
});
