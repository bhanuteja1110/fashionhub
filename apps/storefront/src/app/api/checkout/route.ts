import { NextResponse, type NextRequest } from "next/server";
import {
  buildRateLimitHeaders,
  checkoutSchema,
  createRateLimiter,
  createSupabaseAdminClient,
  getClientIp,
  isRazorpayConfigured,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
  sendOrderConfirmationNotification,
  type PlaceOrderRpcResult,
} from "@spread/shared";
import { createRazorpayOrder, getPublicRazorpayKeyId } from "@spread/shared/payments";
import { getRequestSupabaseClient, getSafeErrorMessage } from "@/lib/supabase-helpers";
import { getStoreSettings, getUserProfile } from "@/lib/storefront-data";

const checkoutRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 10,
});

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
  if (!user) {
    return NextResponse.json({ error: "Please sign in to complete checkout." }, { status: 401 });
  }

  const rateLimit = checkoutRateLimiter.check(`checkout:${user.id}:${getClientIp(request)}`);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many checkout attempts. Please wait a moment and try again." },
      { status: 429, headers: buildRateLimitHeaders(rateLimit) }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid checkout request payload." }, { status: 400 });
  }

  const parsed = checkoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Please review your checkout details." },
      { status: 400 }
    );
  }

  const settings = await getStoreSettings();
  const { shipping_address, payment_method, coupon_code, notes, idempotency_key, items } =
    parsed.data;

  if (payment_method === "cod" && !settings.payment_settings.cod_enabled) {
    return NextResponse.json(
      { error: "Cash on Delivery is currently unavailable." },
      { status: 400 }
    );
  }

  if (payment_method === "razorpay") {
    const onlineAvailable =
      settings.payment_settings.online_enabled &&
      settings.payment_settings.razorpay_enabled &&
      isRazorpayConfigured();

    if (!onlineAvailable) {
      return NextResponse.json(
        { error: "Online payment is currently unavailable. Please choose another payment method." },
        { status: 400 }
      );
    }

    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json(
        { error: "Server payment verification credentials are not configured." },
        { status: 503 }
      );
    }
  }

  // Atomically validate stock, compute prices/coupon/shipping/tax, decrement inventory, create order
  const { data: rpcData, error: rpcError } = await supabase.rpc(
    "place_order_transactional",
    {
      p_user_id: user.id,
      p_shipping_address: shipping_address,
      p_payment_method: payment_method,
      p_idempotency_key: idempotency_key,
      p_coupon_code: coupon_code ?? null,
      p_notes: notes ?? null,
      p_items: items && items.length > 0 ? items : null,
    }
  );

  if (rpcError || !rpcData) {
    return NextResponse.json(
      { error: getSafeErrorMessage(rpcError, "Unable to place order.") },
      { status: 400 }
    );
  }

  const orderResult = rpcData as PlaceOrderRpcResult;

  if (payment_method === "razorpay") {
    const admin = createSupabaseAdminClient();
    const keyId = getPublicRazorpayKeyId();

    // Check if an existing gateway_order_id already exists (idempotent replay)
    let gatewayOrderId: string | null = null;
    if (orderResult.idempotent_replay) {
      const { data: existingPayment } = await admin
        .from("payments")
        .select("gateway_order_id")
        .eq("order_id", orderResult.order_id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      gatewayOrderId = existingPayment?.gateway_order_id ?? null;
    }

    let razorpayAmountMinor = Math.round(orderResult.total_amount * 100);
    let razorpayCurrency = settings.currency || "INR";

    if (!gatewayOrderId) {
      try {
        const rzpOrder = await createRazorpayOrder({
          amount: orderResult.total_amount,
          currency: razorpayCurrency,
          receipt: orderResult.order_number,
          notes: {
            order_id: orderResult.order_id,
            order_number: orderResult.order_number,
            user_id: user.id,
          },
        });

        gatewayOrderId = rzpOrder.id;
        razorpayAmountMinor = rzpOrder.amount;
        razorpayCurrency = rzpOrder.currency;

        const { error: paymentUpdateError } = await admin
          .from("payments")
          .update({ gateway_order_id: rzpOrder.id })
          .eq("order_id", orderResult.order_id);

        if (paymentUpdateError) {
          throw new Error(
            paymentUpdateError.message || "Failed to bind payment gateway order reference."
          );
        }
      } catch (err) {
        // Roll back the reserved order & restore stock if gateway order creation fails
        await admin.rpc("mark_payment_failed_transactional", {
          p_order_id: orderResult.order_id,
          p_reason: getSafeErrorMessage(err, "Failed to initialize Razorpay order."),
        });

        return NextResponse.json(
          {
            error: getSafeErrorMessage(
              err,
              "Unable to initialize online payment. Your items remain available."
            ),
          },
          { status: 502 }
        );
      }
    }

    return NextResponse.json({
      order: orderResult,
      razorpay: {
        gateway_order_id: gatewayOrderId,
        amount: razorpayAmountMinor,
        currency: razorpayCurrency,
        key_id: keyId,
      },
    });
  }

  // Cash on Delivery: honestly attempt confirmation notification on first creation
  let notification: { sent: boolean; provider: string; reason?: string } | undefined;
  if (!orderResult.idempotent_replay) {
    const profile = user.email ? null : await getUserProfile(user.id);
    const recipientEmail = (user.email || profile?.email || "").trim();
    if (recipientEmail) {
      notification = await sendOrderConfirmationNotification({
        orderNumber: orderResult.order_number,
        customerName: shipping_address.full_name,
        customerEmail: recipientEmail,
        totalAmount: orderResult.total_amount,
        currency: settings.currency,
        paymentMethod: "cod",
        storeName: settings.store_name,
      });
    }
  }

  return NextResponse.json({
    order: orderResult,
    notification,
  });
}
