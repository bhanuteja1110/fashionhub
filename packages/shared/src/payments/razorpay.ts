import { createHmac, timingSafeEqual } from "node:crypto";
import { toMinorUnits } from "../domain/pricing";
import { getServerEnv, isRazorpayConfigured } from "../env";

export interface CreateRazorpayOrderInput {
  /** Order amount in major currency units (e.g. INR rupees, NOT paise). */
  amount: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string>;
  /** Optional credential overrides for testing; defaults to server environment variables. */
  credentials?: {
    keyId: string;
    keySecret: string;
  };
}

export interface RazorpayOrderResponse {
  id: string;
  entity: "order";
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string | null;
  status: string;
  attempts: number;
  notes: Record<string, string> | string[];
  created_at: number;
}

export interface RazorpayOrderPaymentEntity {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  method?: string | null;
  captured?: boolean;
  error_description?: string | null;
  error_reason?: string | null;
  created_at?: number;
}

export interface VerifyPaymentSignatureInput {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  secret?: string;
}

export interface VerifyWebhookSignatureInput {
  rawBody: string;
  signature: string;
  secret?: string;
}

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";
const HEX_PATTERN = /^[0-9a-fA-F]+$/;

function constantTimeHexEqual(expectedHex: string, providedHex: string): boolean {
  const cleanExpected = expectedHex.trim().toLowerCase();
  const cleanProvided = providedHex.trim().toLowerCase();

  if (
    !cleanExpected ||
    !cleanProvided ||
    cleanExpected.length !== cleanProvided.length ||
    cleanExpected.length % 2 !== 0 ||
    !HEX_PATTERN.test(cleanProvided)
  ) {
    return false;
  }

  const expectedBuf = Buffer.from(cleanExpected, "hex");
  const providedBuf = Buffer.from(cleanProvided, "hex");

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Return the public Razorpay Key ID (safe to pass to Razorpay Checkout modal)
 * ONLY when full Razorpay server credentials are configured.
 */
export function getPublicRazorpayKeyId(): string | null {
  if (!isRazorpayConfigured()) return null;
  return getServerEnv().razorpayKeyId || null;
}

/**
 * Create a Razorpay order via the official Razorpay REST API.
 * Must only be invoked on the server after creating a verified server-side Famous Fashion Hub order.
 */
export async function createRazorpayOrder(
  input: CreateRazorpayOrderInput
): Promise<RazorpayOrderResponse> {
  if (typeof window !== "undefined") {
    throw new Error("createRazorpayOrder() can only be called on the server.");
  }

  const env = getServerEnv();
  const keyId = input.credentials?.keyId || env.razorpayKeyId;
  const keySecret = input.credentials?.keySecret || env.razorpayKeySecret;

  if (!keyId || !keySecret) {
    throw new Error(
      "Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server."
    );
  }

  const amountMinor = toMinorUnits(input.amount);
  if (amountMinor <= 0) {
    throw new Error("Razorpay order amount must be greater than zero.");
  }

  const receipt = input.receipt.trim().slice(0, 40);
  const currency = (input.currency || "INR").trim().toUpperCase();
  const authHeader = Buffer.from(`${keyId}:${keySecret}`, "utf8").toString("base64");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  let response: Response;
  try {
    response = await fetch(`${RAZORPAY_API_BASE}/orders`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${authHeader}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountMinor,
        currency,
        receipt,
        notes: input.notes ?? {},
      }),
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("Payment gateway request timed out. Please try again.");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    let errorMessage = `Razorpay order creation failed with HTTP ${response.status}`;
    try {
      const payload = (await response.json()) as {
        error?: { description?: string; code?: string };
      };
      if (payload.error?.description) {
        errorMessage = `Razorpay error: ${payload.error.description}`;
      }
    } catch {
      // Ignore JSON parse errors on error response
    }
    throw new Error(errorMessage);
  }

  return (await response.json()) as RazorpayOrderResponse;
}

/**
 * Fetches payments attempted against an existing Razorpay Order ID from Razorpay's API.
 * Used for server-side payment reconciliation during uncertain/interrupted checkouts.
 */
export async function fetchRazorpayOrderPayments(
  razorpayOrderId: string
): Promise<RazorpayOrderPaymentEntity[]> {
  if (typeof window !== "undefined") {
    throw new Error("fetchRazorpayOrderPayments() can only be called on the server.");
  }

  const cleanOrderId = razorpayOrderId.trim();
  if (!cleanOrderId) return [];

  if (!isRazorpayConfigured()) {
    throw new Error(
      "Razorpay credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured on the server."
    );
  }

  const env = getServerEnv();
  const authHeader = Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`, "utf8").toString(
    "base64"
  );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);

  let response: Response;
  try {
    response = await fetch(
      `${RAZORPAY_API_BASE}/orders/${encodeURIComponent(cleanOrderId)}/payments`,
      {
        method: "GET",
        headers: {
          Authorization: `Basic ${authHeader}`,
        },
        cache: "no-store",
        signal: controller.signal,
      }
    );
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("Payment status check timed out. Please try again.");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw new Error(`Unable to verify Razorpay order status (HTTP ${response.status}).`);
  }

  const payload = (await response.json()) as { items?: RazorpayOrderPaymentEntity[] };
  return Array.isArray(payload.items) ? payload.items : [];
}

/**
 * Cryptographically verify Razorpay Checkout callback signature using
 * HMAC-SHA256(`${razorpayOrderId}|${razorpayPaymentId}`) and timingSafeEqual.
 */
export function verifyRazorpayPaymentSignature(
  input: VerifyPaymentSignatureInput
): boolean {
  const effectiveSecret =
    input.secret ?? (typeof window === "undefined" ? getServerEnv().razorpayKeySecret : "");

  if (
    !effectiveSecret ||
    !input.razorpayOrderId ||
    !input.razorpayPaymentId ||
    !input.razorpaySignature
  ) {
    return false;
  }

  const payload = `${input.razorpayOrderId.trim()}|${input.razorpayPaymentId.trim()}`;
  const expected = createHmac("sha256", effectiveSecret)
    .update(payload, "utf8")
    .digest("hex");

  return constantTimeHexEqual(expected, input.razorpaySignature);
}

/**
 * Cryptographically verify Razorpay webhook `x-razorpay-signature` header
 * against the raw request body using HMAC-SHA256 and timingSafeEqual.
 */
export function verifyRazorpayWebhookSignature(
  input: VerifyWebhookSignatureInput
): boolean {
  const effectiveSecret =
    input.secret ??
    (typeof window === "undefined" ? getServerEnv().razorpayWebhookSecret : "");

  if (!effectiveSecret || !input.rawBody || !input.signature) {
    return false;
  }

  const expected = createHmac("sha256", effectiveSecret)
    .update(input.rawBody, "utf8")
    .digest("hex");

  return constantTimeHexEqual(expected, input.signature);
}
