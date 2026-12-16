import { cookies } from "next/headers";
import {
  createSupabasePublicServerClient,
  createSupabaseServerClient,
  isSupabaseConfigured,
  type TypedSupabaseClient,
} from "@spread/shared";

export async function getRequestSupabaseClient(): Promise<TypedSupabaseClient | null> {
  if (!isSupabaseConfigured()) return null;
  const cookieStore = await cookies();
  // `@supabase/ssr` 0.6.x declares a 3-param SupabaseClient generic while
  // `@supabase/supabase-js` 2.x expects 4 params; normalize to TypedSupabaseClient.
  return createSupabaseServerClient(cookieStore) as unknown as TypedSupabaseClient;
}

export function getPublicSupabaseClient(): TypedSupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  return createSupabasePublicServerClient();
}

export async function getCurrentUser() {
  const supabase = await getRequestSupabaseClient();
  if (!supabase) return null;
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user ?? null;
  } catch {
    return null;
  }
}

const INTERNAL_ERROR_PATTERN =
  /\b(sqlstate|errcode|pg\w+|relation\s+"|column\s+"|syntax error|duplicate key|violates .* constraint|row-level security|permission denied for|jwt|service_role|supabase_|razorpay_key_secret|webhook_secret|postgres|supabase\.co|fetch failed|econnrefused|etimedout|socket hang up|aborterror|internal server error)\b/i;

const SAFE_BUSINESS_ERROR_PREFIXES = [
  "insufficient stock",
  "your cart is empty",
  "coupon",
  "minimum purchase",
  "you have already used",
  "cash on delivery",
  "online payment",
  "item quantity",
  "complete shipping address",
  "product ",
  "only pending orders",
  "cancelled orders",
  "order ",
  "this email belongs to",
  "please ",
  "unable to ",
];

export function getSafeErrorMessage(
  error: unknown,
  fallback = "We couldn't complete your request. Please try again."
): string {
  if (!error) return fallback;

  let raw = "";
  let code = "";
  if (typeof error === "string") {
    raw = error;
  } else if (typeof error === "object") {
    if ("message" in error && typeof error.message === "string") {
      raw = error.message;
    }
    if ("code" in error && typeof error.code === "string") {
      code = error.code;
    }
  }

  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  if (code === "23505") {
    return "This request conflicts with an existing record. Please refresh and try again.";
  }

  if (INTERNAL_ERROR_PATTERN.test(trimmed)) {
    return fallback;
  }

  const lower = trimmed.toLowerCase();
  if (
    trimmed.length <= 200 &&
    !trimmed.includes("\n") &&
    !trimmed.includes("{") &&
    (code === "P0001" ||
      code === "22023" ||
      SAFE_BUSINESS_ERROR_PREFIXES.some((prefix) => lower.startsWith(prefix)))
  ) {
    return trimmed;
  }

  return trimmed.length <= 160 && !trimmed.includes("\n") && !/[{}[\]`]/.test(trimmed)
    ? trimmed
    : fallback;
}
