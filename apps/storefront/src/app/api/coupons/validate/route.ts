import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  applyCouponSchema,
  buildRateLimitHeaders,
  calculateOrderTotals,
  createRateLimiter,
  createSupabaseAdminClient,
  getClientIp,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
  validateCoupon,
  type Coupon,
} from "@spread/shared";
import { getPublicSupabaseClient, getRequestSupabaseClient } from "@/lib/supabase-helpers";
import {
  getStoreSettings,
  getUserCart,
  hydrateVariantsForCart,
} from "@/lib/storefront-data";

const couponValidateRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 15,
});

const couponRequestSchema = applyCouponSchema.extend({
  guest_email: z.string().trim().toLowerCase().email().max(254).optional().nullable(),
  items: z
    .array(
      z.object({
        variant_id: z.string().uuid(),
        quantity: z.coerce.number().int().min(1).max(50),
      })
    )
    .optional(),
});

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Store backend is not configured yet." },
      { status: 503 }
    );
  }

  const supabase = await getRequestSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Store backend unavailable." }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const rateLimit = couponValidateRateLimiter.check(
    `coupon:${user ? user.id : "guest"}:${getClientIp(request)}`
  );
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { valid: false, error: "Too many coupon attempts. Please wait a minute and try again." },
      {
        status: 429,
        headers: { ...PRIVATE_NO_STORE_HEADERS, ...buildRateLimitHeaders(rateLimit) },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const parsed = couponRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Enter a valid coupon code." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const publicClient = getPublicSupabaseClient() ?? supabase;

  // Compute subtotal strictly from live server DB prices
  const lineItems =
    parsed.data.items && parsed.data.items.length > 0
      ? await hydrateVariantsForCart(publicClient, parsed.data.items)
      : user
        ? await getUserCart(user.id)
        : [];

  if (lineItems.length === 0) {
    return NextResponse.json(
      { valid: false, error: "Add items to your cart before applying a coupon." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const settings = await getStoreSettings();
  const baseTotals = calculateOrderTotals({
    items: lineItems.map((i) => ({
      unitPrice: i.unit_price,
      quantity: i.quantity,
      requiresShipping: i.requires_shipping,
    })),
    shippingCharge: settings.shipping_charge,
    freeShippingThreshold: settings.free_shipping_threshold,
    taxConfig: settings.tax_configuration,
  });

  // Query coupon (use admin client if available to surface exact expiry/inactive reason)
  const adminClient = isSupabaseAdminConfigured() ? createSupabaseAdminClient() : null;
  const lookupClient = adminClient ?? publicClient;
  const { data: couponData } = await lookupClient
    .from("coupons")
    .select("*")
    .eq("code", parsed.data.code)
    .maybeSingle();

  const coupon = (couponData as Coupon | null) ?? null;

  let customerRedemptions = 0;
  if (coupon) {
    let targetUserId: string | null = user?.id ?? null;
    if (!targetUserId && parsed.data.guest_email && adminClient) {
      const { data: existingProfile } = await adminClient
        .from("profiles")
        .select("id")
        .ilike("email", parsed.data.guest_email)
        .limit(1)
        .maybeSingle();
      targetUserId = existingProfile?.id ?? null;
    }

    if (targetUserId) {
      const redemptionClient = user ? supabase : (adminClient ?? supabase);
      const { count } = await redemptionClient
        .from("coupon_redemptions")
        .select("id", { count: "exact", head: true })
        .eq("coupon_id", coupon.id)
        .eq("user_id", targetUserId);
      customerRedemptions = count ?? 0;
    }
  }

  const result = validateCoupon({
    coupon,
    subtotal: baseTotals.subtotal,
    customerRedemptionCount: customerRedemptions,
  });

  if (!result.valid) {
    return NextResponse.json(
      { valid: false, code: result.code, error: result.reason },
      { status: 400 }
    );
  }

  const totals = calculateOrderTotals({
    items: lineItems.map((i) => ({
      unitPrice: i.unit_price,
      quantity: i.quantity,
      requiresShipping: i.requires_shipping,
    })),
    discountAmount: result.discountAmount,
    shippingCharge: settings.shipping_charge,
    freeShippingThreshold: settings.free_shipping_threshold,
    taxConfig: settings.tax_configuration,
  });

  return NextResponse.json({
    valid: true,
    coupon: {
      code: result.coupon.code,
      discount_type: result.coupon.discount_type,
      discount_value: result.coupon.discount_value,
      minimum_purchase: result.coupon.minimum_purchase,
      maximum_discount: result.coupon.maximum_discount,
    },
    discountAmount: result.discountAmount,
    totals,
  });
}
