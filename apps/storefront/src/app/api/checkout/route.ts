import { after, NextResponse, type NextRequest } from "next/server";
import {
  buildRateLimitHeaders,
  checkoutSchema,
  createRateLimiter,
  createSupabaseAdminClient,
  formatCurrency,
  getClientIp,
  isRazorpayConfigured,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
  sendOrderConfirmationNotification,
  sendPaymentConfirmationNotification,
  type PlaceOrderRpcResult,
  type VerifyPaymentRpcResult,
} from "@spread/shared";
import {
  createRazorpayOrder,
  fetchRazorpayOrderPayments,
  getPublicRazorpayKeyId,
} from "@spread/shared/payments";
import { getRequestSupabaseClient, getSafeErrorMessage } from "@/lib/supabase-helpers";
import { getStoreSettingsUncached, getUserProfile } from "@/lib/storefront-data";
import { syncLocalCatalogChange } from "@/lib/catalog-sync-server";
import {
  buildGuestOrderCookieValue,
  getGuestOrderCookieOptions,
  GUEST_ORDER_COOKIE_NAME,
  resolveOrCreateGuestCustomer,
} from "@/lib/guest-order-access";

const checkoutRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 10,
});

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Store checkout is temporarily unavailable." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = await getRequestSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Store checkout is temporarily unavailable." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid checkout request payload." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const parsed = checkoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Please review your checkout details." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const {
    shipping_address,
    guest_email,
    payment_method,
    cod_advance_amount,
    coupon_code,
    notes,
    idempotency_key,
    items,
  } = parsed.data;

  const isGuestCheckout = !user;

  if (isGuestCheckout) {
    if (!guest_email) {
      return NextResponse.json(
        { error: "Please enter a valid email address to continue checkout." },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    if (!items || items.length === 0) {
      return NextResponse.json(
        { error: "Your checkout items are missing. Please return to the product or cart." },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json(
        {
          error:
            "Guest checkout is temporarily unavailable. Please sign in or contact store support.",
        },
        { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
  }

  const rateKey = user
    ? `checkout:${user.id}:${getClientIp(request)}`
    : `checkout:guest:${getClientIp(request)}:${guest_email ?? "anon"}`;

  const rateLimit = checkoutRateLimiter.check(rateKey);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many checkout attempts. Please wait a moment and try again." },
      {
        status: 429,
        headers: { ...PRIVATE_NO_STORE_HEADERS, ...buildRateLimitHeaders(rateLimit) },
      }
    );
  }

  const settings = await getStoreSettingsUncached();
  const codMinAdvance = Math.max(
    0,
    Number(settings.payment_settings.cod_min_advance_amount ?? 0)
  );

  if (payment_method === "cod") {
    if (!settings.payment_settings.cod_enabled) {
      return NextResponse.json(
        { error: "Cash on Delivery is currently unavailable." },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    if (codMinAdvance > 0) {
      if (!isRazorpayConfigured() || !isSupabaseAdminConfigured()) {
        return NextResponse.json(
          {
            error: `Cash on Delivery requires a ${formatCurrency(codMinAdvance, settings.currency)} online advance, and online payment is temporarily unavailable.`,
          },
          { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
        );
      }
    }
  }

  if (payment_method === "razorpay") {
    const onlineAvailable =
      settings.payment_settings.online_enabled &&
      settings.payment_settings.razorpay_enabled &&
      isRazorpayConfigured();

    if (!onlineAvailable) {
      return NextResponse.json(
        { error: "Online payment is currently unavailable. Please choose another payment method." },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json(
        { error: "Online payment service is temporarily unavailable." },
        { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
  }

  let effectiveUserId: string;
  let effectiveEmail: string;
  let rpcClient = supabase;

  if (user) {
    effectiveUserId = user.id;
    effectiveEmail = (user.email || "").trim();
  } else {
    try {
      const admin = createSupabaseAdminClient();
      const guestCustomer = await resolveOrCreateGuestCustomer(admin, {
        email: guest_email!,
        fullName: shipping_address.full_name,
        phone: shipping_address.phone,
      });
      effectiveUserId = guestCustomer.userId;
      effectiveEmail = guestCustomer.email;
      rpcClient = admin;
    } catch (err) {
      const msg = getSafeErrorMessage(err, "Unable to start guest checkout right now.");
      const status = msg.toLowerCase().includes("administrator") ? 403 : 500;
      return NextResponse.json({ error: msg }, { status, headers: PRIVATE_NO_STORE_HEADERS });
    }
  }

  const { data: rpcData, error: rpcError } = await rpcClient.rpc(
    "place_order_transactional",
    {
      p_user_id: effectiveUserId,
      p_shipping_address: shipping_address,
      p_payment_method: payment_method,
      p_idempotency_key: idempotency_key,
      p_coupon_code: coupon_code ?? null,
      p_notes: notes ?? null,
      p_items: items && items.length > 0 ? items : null,
      p_cod_advance_amount: payment_method === "cod" ? (cod_advance_amount ?? null) : null,
    }
  );

  if (rpcError || !rpcData) {
    return NextResponse.json(
      { error: getSafeErrorMessage(rpcError, "Unable to place order right now.") },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const orderResult = rpcData as PlaceOrderRpcResult;
  const isHttpsRequest =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase() === "https" ||
    request.nextUrl.protocol === "https:";

  const attachGuestCookieIfNeeded = (response: NextResponse) => {
    if (isGuestCheckout) {
      const existingCookie = request.cookies.get(GUEST_ORDER_COOKIE_NAME)?.value;
      const nextCookieValue = buildGuestOrderCookieValue(
        existingCookie,
        orderResult.order_id,
        effectiveUserId
      );
      response.cookies.set(
        GUEST_ORDER_COOKIE_NAME,
        nextCookieValue,
        getGuestOrderCookieOptions(isHttpsRequest)
      );
    }
    return response;
  };

  if (orderResult.idempotent_replay) {
    if (orderResult.order_status === "cancelled") {
      return NextResponse.json(
        {
          error: "Your previous payment attempt was cancelled. Please review and try again.",
          code: "ORDER_CANCELLED",
        },
        { status: 409, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    if (
      orderResult.payment_status === "paid" ||
      orderResult.payment_status === "partially_paid"
    ) {
      return attachGuestCookieIfNeeded(
        NextResponse.json(
          {
            order: orderResult,
            already_paid: true,
          },
          { headers: PRIVATE_NO_STORE_HEADERS }
        )
      );
    }
  }

  const isPartialCod =
    payment_method === "cod" && Number(orderResult.cod_advance_amount ?? 0) > 0;
  const onlineChargeAmount =
    Number(orderResult.total_amount) <= 0
      ? 0
      : payment_method === "razorpay"
        ? Number(orderResult.total_amount)
        : isPartialCod
          ? Number(orderResult.cod_advance_amount)
          : 0;

  if (onlineChargeAmount > 0) {
    const admin = createSupabaseAdminClient();
    const keyId = getPublicRazorpayKeyId();

    let gatewayOrderId: string | null = null;
    if (orderResult.idempotent_replay) {
      const { data: existingPayment } = await admin
        .from("payments")
        .select("gateway_order_id")
        .eq("order_id", orderResult.order_id)
        .eq("payment_gateway", "razorpay")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      gatewayOrderId = existingPayment?.gateway_order_id ?? null;

      // Reconcile if Razorpay already captured an earlier attempt before retrying
      if (gatewayOrderId) {
        try {
          const expectedMinor = Math.round(onlineChargeAmount * 100);
          const payments = await fetchRazorpayOrderPayments(gatewayOrderId);
          const captured = payments.find(
            (p) =>
              p.status === "captured" &&
              p.order_id === gatewayOrderId &&
              p.amount === expectedMinor
          );

          if (captured) {
            const { data: verifyData, error: verifyErr } = await admin.rpc(
              "verify_payment_and_confirm_order",
              {
                p_order_id: orderResult.order_id,
                p_gateway_order_id: gatewayOrderId,
                p_gateway_payment_id: captured.id,
                p_transaction_reference: captured.id,
              }
            );

            if (!verifyErr && verifyData) {
              const verified = verifyData as VerifyPaymentRpcResult;
              const profile = effectiveEmail ? null : user ? await getUserProfile(user.id) : null;
              const recipientEmail = (effectiveEmail || profile?.email || "").trim();
              if (!verified.already_verified && recipientEmail) {
                after(async () => {
                  await sendPaymentConfirmationNotification({
                    orderNumber: orderResult.order_number,
                    customerName: shipping_address.full_name,
                    customerEmail: recipientEmail,
                    totalAmount: orderResult.total_amount,
                    codAdvanceAmount: isPartialCod
                      ? Number(orderResult.cod_advance_amount)
                      : undefined,
                    codBalanceAmount: isPartialCod
                      ? Number(orderResult.cod_balance_amount)
                      : undefined,
                    currency: settings.currency,
                    paymentMethod: orderResult.payment_method,
                    storeName: settings.store_name,
                  });
                });
              }

              return attachGuestCookieIfNeeded(
                NextResponse.json(
                  {
                    order: {
                      ...orderResult,
                      order_status: verified.order_status,
                      payment_status: verified.payment_status,
                    },
                    already_paid: true,
                  },
                  { headers: PRIVATE_NO_STORE_HEADERS }
                )
              );
            }
          }
        } catch {
          // Proceed with returning the bound gateway_order_id for checkout retry
        }
      }
    }

    let razorpayAmountMinor = Math.round(onlineChargeAmount * 100);
    let razorpayCurrency = (settings.currency || "INR").trim().toUpperCase();

    if (!gatewayOrderId) {
      try {
        const rzpOrder = await createRazorpayOrder({
          amount: onlineChargeAmount,
          currency: razorpayCurrency,
          receipt: orderResult.order_number,
          notes: {
            order_id: orderResult.order_id,
            order_number: orderResult.order_number,
            user_id: effectiveUserId,
            payment_mode: isPartialCod ? "cod_advance" : "full_online",
            cod_advance_amount: String(orderResult.cod_advance_amount ?? 0),
            cod_balance_amount: String(orderResult.cod_balance_amount ?? 0),
          },
        });

        gatewayOrderId = rzpOrder.id;
        razorpayAmountMinor = rzpOrder.amount;
        razorpayCurrency = rzpOrder.currency;

        const { data: boundPayment, error: paymentUpdateError } = await admin
          .from("payments")
          .update({ gateway_order_id: rzpOrder.id })
          .eq("order_id", orderResult.order_id)
          .eq("payment_gateway", "razorpay")
          .is("gateway_order_id", null)
          .select("gateway_order_id")
          .maybeSingle();

        if (paymentUpdateError) {
          throw new Error("Unable to initialize payment gateway reference.");
        }

        if (!boundPayment?.gateway_order_id) {
          const { data: racePayment } = await admin
            .from("payments")
            .select("gateway_order_id")
            .eq("order_id", orderResult.order_id)
            .eq("payment_gateway", "razorpay")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (racePayment?.gateway_order_id) {
            gatewayOrderId = racePayment.gateway_order_id;
          }
        }
      } catch (err) {
        await admin.rpc("mark_payment_failed_transactional", {
          p_order_id: orderResult.order_id,
          p_reason: "Failed to initialize Razorpay order.",
        });

        return NextResponse.json(
          {
            error: getSafeErrorMessage(
              err,
              "Unable to start online payment right now. Your cart has been preserved."
            ),
          },
          { status: 502, headers: PRIVATE_NO_STORE_HEADERS }
        );
      }
    }

    if (!orderResult.idempotent_replay) {
      await syncLocalCatalogChange("inventory_updated");
    }

    return attachGuestCookieIfNeeded(
      NextResponse.json(
        {
          order: orderResult,
          razorpay: {
            gateway_order_id: gatewayOrderId,
            amount: razorpayAmountMinor,
            currency: razorpayCurrency,
            key_id: keyId,
            is_cod_advance: isPartialCod,
          },
        },
        { headers: PRIVATE_NO_STORE_HEADERS }
      )
    );
  }

  // Classic COD or ₹0 discount-covered order: send confirmation email asynchronously
  if (!orderResult.idempotent_replay) {
    const profile = effectiveEmail ? null : user ? await getUserProfile(user.id) : null;
    const recipientEmail = (effectiveEmail || profile?.email || "").trim();
    if (recipientEmail) {
      after(async () => {
        await sendOrderConfirmationNotification({
          orderNumber: orderResult.order_number,
          customerName: shipping_address.full_name,
          customerEmail: recipientEmail,
          totalAmount: orderResult.total_amount,
          currency: settings.currency,
          paymentMethod: orderResult.payment_method,
          storeName: settings.store_name,
        });
      });
    }

    await syncLocalCatalogChange("inventory_updated");
  }

  return attachGuestCookieIfNeeded(
    NextResponse.json(
      {
        order: orderResult,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    )
  );
}
