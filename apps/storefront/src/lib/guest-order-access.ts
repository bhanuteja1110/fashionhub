import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import {
  getServerEnv,
  getStoreUrl,
  isSendableCustomerEmail,
  normalizePhoneToE164,
  type Order,
  type OrderItem,
  type OrderStatusHistory,
  type Payment,
  type TypedSupabaseClient,
} from "@spread/shared";
import type { OrderWithDetails } from "./types";

export const GUEST_ORDER_COOKIE_NAME = "ffh_guest_order_access";
const GUEST_ORDER_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_STORED_TOKENS = 5;

interface GuestOrderTokenPayload {
  o: string; // orderId
  u: string; // userId
  e: number; // expiresAt (epoch ms)
}

function getSigningSecret(): string {
  const env = getServerEnv();
  const secret = env.revalidationSecret || env.supabaseServiceRoleKey;
  if (!secret) {
    throw new Error("Server signing secret is not configured for guest checkout.");
  }
  return secret;
}

function signPayload(encodedPayload: string): string {
  return createHmac("sha256", getSigningSecret())
    .update(`ffh-guest-order-v1:${encodedPayload}`)
    .digest("hex");
}

function createSingleGuestOrderToken(orderId: string, userId: string): string {
  const payload: GuestOrderTokenPayload = {
    o: orderId,
    u: userId,
    e: Date.now() + GUEST_ORDER_TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signPayload(encoded);
  return `${encoded}.${signature}`;
}

function verifySingleGuestOrderToken(
  token: string
): { orderId: string; userId: string } | null {
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!encoded || !providedSig) return null;

  let expectedSig: string;
  try {
    expectedSig = signPayload(encoded);
  } catch {
    return null;
  }

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<GuestOrderTokenPayload>;
    if (
      typeof parsed.o !== "string" ||
      typeof parsed.u !== "string" ||
      typeof parsed.e !== "number"
    ) {
      return null;
    }
    if (parsed.e <= Date.now()) {
      return null;
    }
    return { orderId: parsed.o, userId: parsed.u };
  } catch {
    return null;
  }
}

/**
 * Appends a signed guest order token to an existing cookie string (retaining up to 5 recent valid tokens).
 */
export function buildGuestOrderCookieValue(
  existingCookieValue: string | undefined,
  orderId: string,
  userId: string
): string {
  const freshToken = createSingleGuestOrderToken(orderId, userId);
  const existing = (existingCookieValue ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((token) => {
      const verified = verifySingleGuestOrderToken(token);
      return Boolean(verified && verified.orderId !== orderId);
    });

  return [freshToken, ...existing].slice(0, MAX_STORED_TOKENS).join(",");
}

export function getGuestOrderCookieOptions(isHttpsRequest?: boolean) {
  const secure =
    typeof isHttpsRequest === "boolean"
      ? isHttpsRequest
      : getStoreUrl().startsWith("https://");

  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge: Math.floor(GUEST_ORDER_TOKEN_TTL_MS / 1000),
  };
}

/**
 * Verifies whether the incoming cookie header authorizes guest access to `orderId`.
 */
export function verifyGuestOrderFromCookieValue(
  cookieValue: string | undefined,
  orderId: string
): { orderId: string; userId: string } | null {
  if (!cookieValue || !orderId) return null;
  const tokens = cookieValue
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, MAX_STORED_TOKENS);

  for (const token of tokens) {
    const verified = verifySingleGuestOrderToken(token);
    if (verified && verified.orderId === orderId) {
      return verified;
    }
  }
  return null;
}

export async function getVerifiedGuestOrderAccess(
  orderId: string
): Promise<{ orderId: string; userId: string } | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(GUEST_ORDER_COOKIE_NAME)?.value;
  return verifyGuestOrderFromCookieValue(raw, orderId);
}

/**
 * Resolves an existing customer account by email or provisions a silent guest
 * `auth.users` + `profiles` customer record via the Supabase Admin API so guest
 * orders run through the exact same ACID `place_order_transactional` RPC with
 * zero database schema changes and full Owner Dashboard visibility.
 */
export async function resolveOrCreateGuestCustomer(
  admin: TypedSupabaseClient,
  params: {
    email?: string | null;
    fullName: string;
    phone: string;
  }
): Promise<{ userId: string; email: string }> {
  const normalizedEmail = (params.email ?? "").trim().toLowerCase();
  const cleanName = params.fullName.trim();
  const cleanPhone = normalizePhoneToE164(params.phone) || params.phone.trim();

  if (!normalizedEmail) {
    // 1. Resolve existing customer profile by canonical phone when email is omitted
    if (cleanPhone) {
      const { data: existingPhoneProfile } = await admin
        .from("profiles")
        .select("id, email, role")
        .eq("phone", cleanPhone)
        .limit(1)
        .maybeSingle();

      if (existingPhoneProfile?.id) {
        if (
          existingPhoneProfile.role === "owner" ||
          existingPhoneProfile.role === "staff"
        ) {
          throw new Error(
            "This mobile number belongs to a store administrator account. Please sign in to continue checkout."
          );
        }
        return {
          userId: existingPhoneProfile.id,
          email: isSendableCustomerEmail(existingPhoneProfile.email)
            ? existingPhoneProfile.email
            : "",
        };
      }
    }

    // 2. Provision a silent phone-authenticated customer auth record when possible
    if (cleanPhone) {
      const { data: phoneCreated, error: phoneCreateError } =
        await admin.auth.admin.createUser({
          phone: cleanPhone,
          phone_confirm: true,
          user_metadata: {
            full_name: cleanName,
            phone: cleanPhone,
            is_guest: true,
          },
        });

      if (!phoneCreateError && phoneCreated?.user?.id) {
        await admin.from("profiles").upsert(
          {
            id: phoneCreated.user.id,
            email: "",
            full_name: cleanName,
            phone: cleanPhone,
            role: "customer",
          },
          { onConflict: "id", ignoreDuplicates: true }
        );
        return { userId: phoneCreated.user.id, email: "" };
      }

      // Check for concurrent profile creation by mobile number
      const { data: racePhoneProfile } = await admin
        .from("profiles")
        .select("id, email, role")
        .eq("phone", cleanPhone)
        .limit(1)
        .maybeSingle();

      if (racePhoneProfile?.id) {
        if (
          racePhoneProfile.role === "owner" ||
          racePhoneProfile.role === "staff"
        ) {
          throw new Error(
            "This mobile number belongs to a store administrator account. Please sign in to continue checkout."
          );
        }
        return {
          userId: racePhoneProfile.id,
          email: isSendableCustomerEmail(racePhoneProfile.email)
            ? racePhoneProfile.email
            : "",
        };
      }
    }

    // 3. Fallback when Supabase phone provider isn't enabled: internal unique guest auth account
    const phoneDigits = cleanPhone.replace(/\D/g, "") || "guest";
    const uniqueTag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const internalAuthEmail = `guest+${phoneDigits}.${uniqueTag}@guest.internal`;
    const { data: fallbackCreated, error: fallbackError } =
      await admin.auth.admin.createUser({
        email: internalAuthEmail,
        email_confirm: true,
        user_metadata: {
          full_name: cleanName,
          phone: cleanPhone,
          is_guest: true,
        },
      });

    if (!fallbackError && fallbackCreated?.user?.id) {
      await admin.from("profiles").upsert(
        {
          id: fallbackCreated.user.id,
          email: "",
          full_name: cleanName,
          phone: cleanPhone || null,
          role: "customer",
        },
        { onConflict: "id", ignoreDuplicates: false }
      );
      return { userId: fallbackCreated.user.id, email: "" };
    }

    throw new Error("Unable to initialize guest checkout right now. Please try again.");
  }

  // 1. Resolve existing auth user by exact case-insensitive email match via indexed SQL RPC
  const { data: existingAuthUserId } = await admin.rpc("get_auth_user_id_by_email", {
    p_email: normalizedEmail,
  });

  if (existingAuthUserId) {
    const { data: existingProfile } = await admin
      .from("profiles")
      .select("id, role")
      .eq("id", existingAuthUserId)
      .maybeSingle();

    if (existingProfile?.role === "owner" || existingProfile?.role === "staff") {
      throw new Error(
        "This email belongs to a store administrator account. Please sign in or use a different email address."
      );
    }

    if (!existingProfile) {
      await admin.from("profiles").upsert(
        {
          id: existingAuthUserId,
          email: normalizedEmail,
          full_name: cleanName,
          phone: cleanPhone || null,
          role: "customer",
        },
        { onConflict: "id", ignoreDuplicates: true }
      );
    }

    return { userId: existingAuthUserId, email: normalizedEmail };
  }

  // 2. Also guard against orphaned profile row with exact lowercase email match
  const { data: exactProfile } = await admin
    .from("profiles")
    .select("id, role")
    .eq("email", normalizedEmail)
    .limit(1)
    .maybeSingle();

  if (exactProfile?.id) {
    if (exactProfile.role === "owner" || exactProfile.role === "staff") {
      throw new Error(
        "This email belongs to a store administrator account. Please sign in or use a different email address."
      );
    }
    return { userId: exactProfile.id, email: normalizedEmail };
  }

  // 3. Provision a new customer auth record (triggers handle_new_user -> role='customer')
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: normalizedEmail,
    email_confirm: true,
    user_metadata: {
      full_name: cleanName,
      phone: cleanPhone,
      is_guest: true,
    },
  });

  if (!createError && created?.user?.id) {
    // Ensure profile row exists even if auth trigger ran asynchronously
    await admin.from("profiles").upsert(
      {
        id: created.user.id,
        email: normalizedEmail,
        full_name: cleanName,
        phone: cleanPhone || null,
        role: "customer",
      },
      { onConflict: "id", ignoreDuplicates: true }
    );
    return { userId: created.user.id, email: normalizedEmail };
  }

  // 4. Handle concurrent signup race (email created simultaneously in auth.users)
  const { data: raceAuthUserId } = await admin.rpc("get_auth_user_id_by_email", {
    p_email: normalizedEmail,
  });

  if (raceAuthUserId) {
    const { data: raceProfile } = await admin
      .from("profiles")
      .select("id, role")
      .eq("id", raceAuthUserId)
      .maybeSingle();

    if (raceProfile?.role === "owner" || raceProfile?.role === "staff") {
      throw new Error(
        "This email belongs to a store administrator account. Please sign in or use a different email address."
      );
    }

    if (!raceProfile) {
      await admin.from("profiles").upsert(
        {
          id: raceAuthUserId,
          email: normalizedEmail,
          full_name: cleanName,
          phone: cleanPhone || null,
          role: "customer",
        },
        { onConflict: "id", ignoreDuplicates: true }
      );
    }

    return { userId: raceAuthUserId, email: normalizedEmail };
  }

  throw new Error("Unable to initialize guest checkout right now. Please try again.");
}

/**
 * Loads a single order with details strictly for a verified guest order token.
 */
export async function getGuestOrderById(
  admin: TypedSupabaseClient,
  orderId: string,
  userId: string
): Promise<OrderWithDetails | null> {
  const { data: order } = await admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!order) return null;

  const [itemsRes, paymentsRes, historyRes] = await Promise.all([
    admin
      .from("order_items")
      .select("*")
      .eq("order_id", order.id)
      .order("created_at", { ascending: true }),
    admin
      .from("payments")
      .select("*")
      .eq("order_id", order.id)
      .order("created_at", { ascending: false }),
    admin
      .from("order_status_history")
      .select("*")
      .eq("order_id", order.id)
      .order("created_at", { ascending: true }),
  ]);

  return {
    ...(order as Order),
    items: (itemsRes.data ?? []) as OrderItem[],
    payments: (paymentsRes.data ?? []) as Payment[],
    status_history: (historyRes.data ?? []) as OrderStatusHistory[],
  };
}
