import {
  splitStreetAddressLine1,
  type PaymentMethod,
} from "@spread/shared";
import type { HydratedCartItem } from "@/lib/types";

export type CheckoutStep = 1 | 2 | 3 | 4;

export type PaymentStage =
  | "idle"
  | "processing"
  | "opening_gateway"
  | "awaiting_gateway"
  | "verifying";

export interface CheckoutContactValues {
  full_name: string;
  phone: string;
}

export interface CheckoutDeliveryValues {
  house_number: string;
  street_area: string;
  landmark: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
}

export interface CheckoutDraftState {
  step: CheckoutStep;
  maxReachedStep: CheckoutStep;
  contact: CheckoutContactValues;
  delivery: CheckoutDeliveryValues;
  selectedAddressId: string;
  useNewAddressForm: boolean;
  saveToAccount: boolean;
  rememberOnDevice: boolean;
  paymentMethod: PaymentMethod;
  codAdvanceInput: string;
  notes: string;
  appliedCoupon: {
    code: string;
    discountAmount: number;
  } | null;
}

export interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  theme?: {
    color?: string;
  };
  modal?: {
    ondismiss?: () => void;
  };
  handler: (response: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => {
      open: () => void;
      on: (
        event: "payment.failed",
        callback: (response: {
          error?: { description?: string; metadata?: { payment_id?: string } };
        }) => void
      ) => void;
    };
  }
}

export const CHECKOUT_STEPS: readonly {
  step: CheckoutStep;
  shortLabel: string;
  title: string;
}[] = [
  { step: 1, shortLabel: "Contact", title: "Contact Details" },
  { step: 2, shortLabel: "Delivery", title: "Delivery Address" },
  { step: 3, shortLabel: "Payment", title: "Payment Method" },
  { step: 4, shortLabel: "Summary", title: "Order Summary" },
] as const;

const GUEST_CHECKOUT_STORAGE_KEY = "ffh_guest_checkout_profile_v1";
const SESSION_DRAFT_PREFIX = "ffh_checkout_draft_v1";
const RAZORPAY_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";

export interface SavedGuestCheckoutProfile {
  email?: string;
  full_name: string;
  phone: string;
  address_line_1: string;
  address_line_2: string;
  locality: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
}

export function buildDraftStorageKey(options: {
  isBuyNow: boolean;
  isGuest: boolean;
  items: HydratedCartItem[];
}): string {
  const mode = options.isBuyNow
    ? `buy_${options.items[0]?.variant_id ?? "item"}`
    : "cart";
  const scope = options.isGuest ? "guest" : "member";
  return `${SESSION_DRAFT_PREFIX}:${scope}:${mode}`;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function readSessionDraft(key: string): Partial<CheckoutDraftState> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") return null;

    const rawContact =
      parsed.contact && typeof parsed.contact === "object"
        ? (parsed.contact as Record<string, unknown>)
        : {};
    const rawDelivery =
      parsed.delivery && typeof parsed.delivery === "object"
        ? (parsed.delivery as Record<string, unknown>)
        : {};
    const rawCoupon =
      parsed.appliedCoupon && typeof parsed.appliedCoupon === "object"
        ? (parsed.appliedCoupon as Record<string, unknown>)
        : null;

    return {
      step:
        typeof parsed.step === "number" && parsed.step >= 1 && parsed.step <= 4
          ? (parsed.step as CheckoutStep)
          : 1,
      maxReachedStep:
        typeof parsed.maxReachedStep === "number" &&
        parsed.maxReachedStep >= 1 &&
        parsed.maxReachedStep <= 4
          ? (parsed.maxReachedStep as CheckoutStep)
          : 1,
      contact: {
        full_name: asString(rawContact.full_name),
        phone: asString(rawContact.phone),
      },
      delivery: {
        house_number: asString(rawDelivery.house_number),
        street_area: asString(rawDelivery.street_area),
        landmark: asString(rawDelivery.landmark),
        city: asString(rawDelivery.city),
        state: asString(rawDelivery.state),
        postal_code: asString(rawDelivery.postal_code),
        country: asString(rawDelivery.country, "India") || "India",
      },
      selectedAddressId: asString(parsed.selectedAddressId),
      useNewAddressForm:
        typeof parsed.useNewAddressForm === "boolean"
          ? parsed.useNewAddressForm
          : undefined,
      saveToAccount:
        typeof parsed.saveToAccount === "boolean" ? parsed.saveToAccount : undefined,
      rememberOnDevice:
        typeof parsed.rememberOnDevice === "boolean"
          ? parsed.rememberOnDevice
          : undefined,
      paymentMethod:
        parsed.paymentMethod === "razorpay" || parsed.paymentMethod === "cod"
          ? parsed.paymentMethod
          : undefined,
      codAdvanceInput: asString(parsed.codAdvanceInput),
      notes: asString(parsed.notes),
      appliedCoupon:
        rawCoupon &&
        typeof rawCoupon.code === "string" &&
        typeof rawCoupon.discountAmount === "number"
          ? {
              code: rawCoupon.code,
              discountAmount: rawCoupon.discountAmount,
            }
          : null,
    };
  } catch {
    return null;
  }
}

export function writeSessionDraft(key: string, draft: CheckoutDraftState): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Ignore private browsing or storage quota errors
  }
}

export function clearSessionDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}

export function readSavedGuestProfile(): {
  contact: Partial<CheckoutContactValues>;
  delivery: Partial<CheckoutDeliveryValues>;
} | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(GUEST_CHECKOUT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedGuestCheckoutProfile> | null;
    if (!parsed || typeof parsed !== "object") return null;

    const split = splitStreetAddressLine1(
      typeof parsed.address_line_1 === "string" ? parsed.address_line_1 : ""
    );

    return {
      contact: {
        full_name: typeof parsed.full_name === "string" ? parsed.full_name : "",
        phone: typeof parsed.phone === "string" ? parsed.phone : "",
      },
      delivery: {
        house_number: split.houseNumber,
        street_area: split.streetArea,
        landmark:
          typeof parsed.address_line_2 === "string" ? parsed.address_line_2 : "",
        city: typeof parsed.city === "string" ? parsed.city : "",
        state: typeof parsed.state === "string" ? parsed.state : "",
        postal_code: typeof parsed.postal_code === "string" ? parsed.postal_code : "",
        country:
          typeof parsed.country === "string" && parsed.country.trim()
            ? parsed.country
            : "India",
      },
    };
  } catch {
    return null;
  }
}

export function saveGuestProfileToDevice(
  profile: SavedGuestCheckoutProfile | null
): void {
  if (typeof window === "undefined") return;
  try {
    if (!profile) {
      window.localStorage.removeItem(GUEST_CHECKOUT_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(GUEST_CHECKOUT_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore private browsing or storage quota errors
  }
}

export function getItemAvailabilityIssue(item: HydratedCartItem): string | null {
  if (!item.is_available) {
    return "Currently unavailable";
  }
  if (item.track_inventory && !item.continue_selling_out_of_stock) {
    if (item.stock_quantity <= 0) {
      return "Out of stock";
    }
    if (item.quantity > item.stock_quantity) {
      return `Only ${item.stock_quantity} left in stock`;
    }
  }
  return null;
}

let razorpayScriptPromise: Promise<boolean> | null = null;

export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SCRIPT_URL}"]`
    );
    if (existing && existing.dataset.ffhState !== "loading") {
      existing.remove();
    }

    const script =
      document.querySelector<HTMLScriptElement>(`script[src="${RAZORPAY_SCRIPT_URL}"]`) ??
      document.createElement("script");
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;
    script.dataset.ffhState = "loading";

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (!ok) {
        script.dataset.ffhState = "failed";
        script.remove();
        razorpayScriptPromise = null;
      } else {
        script.dataset.ffhState = "loaded";
      }
      resolve(ok);
    };

    const timer = window.setTimeout(() => finish(Boolean(window.Razorpay)), 12_000);
    script.addEventListener("load", () => finish(Boolean(window.Razorpay)), { once: true });
    script.addEventListener("error", () => finish(false), { once: true });

    if (!script.parentNode) {
      document.body.appendChild(script);
    }
  });

  return razorpayScriptPromise;
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 20_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `chk_${crypto.randomUUID()}`;
  }
  return `chk_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}
