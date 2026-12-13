import { NextResponse, type NextRequest } from "next/server";
import {
  createSupabaseAdminClient,
  getOrderOnlinePayableAmount,
  isPartialCodOrder,
  isRazorpayWebhookConfigured,
  isSupabaseAdminConfigured,
  sendPaymentConfirmationNotification,
  type Json,
  type VerifyPaymentRpcResult,
} from "@spread/shared";
import { verifyRazorpayWebhookSignature } from "@spread/shared/payments";
import { getStoreSettings } from "@/lib/storefront-data";
import { syncLocalCatalogChange } from "@/lib/catalog-sync-server";

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        notes?: Record<string, string>;
        error_description?: string;
        error_reason?: string;
      };
    };
    order?: {
      entity?: {
        id?: string;
        amount?: number;
        currency?: string;
        notes?: Record<string, string>;
      };
    };
  };
}

export async function POST(request: NextRequest) {
  if (!isRazorpayWebhookConfigured() || !isSupabaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Webhook verification is not configured." },
      { status: 503 }
    );
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature") ?? "";

  const validSignature = verifyRazorpayWebhookSignature({
    rawBody,
    signature,
  });

  if (!validSignature) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let parsedPayload: RazorpayWebhookPayload;
  try {
    parsedPayload = JSON.parse(rawBody) as RazorpayWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Malformed webhook JSON." }, { status: 400 });
  }

  const eventType = parsedPayload.event ?? "unknown";
  const paymentEntity = parsedPayload.payload?.payment?.entity;
  const orderEntity = parsedPayload.payload?.order?.entity;

  const headerEventId = request.headers.get("x-razorpay-event-id")?.trim();
  const eventId =
    headerEventId ||
    `${eventType}:${paymentEntity?.id ?? orderEntity?.id ?? Date.now().toString()}`;

  const admin = createSupabaseAdminClient();

  // Idempotent webhook event deduplication
  const { error: insertEventError } = await admin.from("webhook_events").insert({
    gateway: "razorpay",
    event_id: eventId,
    event_type: eventType,
    payload: parsedPayload as unknown as Json,
  });

  if (insertEventError) {
    if (insertEventError.code === "23505") {
      return NextResponse.json({ received: true, duplicate: true });
    }
    return NextResponse.json({ error: "Failed to record webhook event." }, { status: 500 });
  }

  // Resolve Famous Fashion Hub order_id via payment notes or gateway_order_id lookup
  const gatewayOrderId = paymentEntity?.order_id ?? orderEntity?.id ?? null;
  let storeOrderId =
    paymentEntity?.notes?.order_id ?? orderEntity?.notes?.order_id ?? null;

  if (!storeOrderId && gatewayOrderId) {
    const { data: paymentRow } = await admin
      .from("payments")
      .select("order_id")
      .eq("gateway_order_id", gatewayOrderId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    storeOrderId = paymentRow?.order_id ?? null;
  }

  if (!storeOrderId) {
    return NextResponse.json({ received: true, ignored: true, reason: "Order reference not found." });
  }

  if (eventType === "payment.captured" || eventType === "order.paid") {
    const [{ data: orderRow }, settings, { data: latestPayment }] = await Promise.all([
      admin
        .from("orders")
        .select(
          "id, order_number, total_amount, cod_advance_amount, cod_balance_amount, payment_method, order_status, payment_status, customer_name_snapshot, customer_email_snapshot"
        )
        .eq("id", storeOrderId)
        .maybeSingle(),
      getStoreSettings(),
      admin
        .from("payments")
        .select("id, gateway_order_id")
        .eq("order_id", storeOrderId)
        .eq("payment_gateway", "razorpay")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (!orderRow) {
      return NextResponse.json({
        received: true,
        ignored: true,
        reason: "Order not found.",
      });
    }

    const partialCod = isPartialCodOrder(orderRow);

    if (orderRow.payment_method !== "razorpay" && !partialCod) {
      return NextResponse.json(
        { error: "Webhook payment event received for non-Razorpay order." },
        { status: 400 }
      );
    }

    if (
      latestPayment?.gateway_order_id &&
      gatewayOrderId &&
      latestPayment.gateway_order_id !== gatewayOrderId
    ) {
      return NextResponse.json(
        { error: "Webhook gateway order ID does not match order payment record." },
        { status: 400 }
      );
    }

    const expectedOnlineAmount = getOrderOnlinePayableAmount(orderRow);
    const expectedAmountMinor = Math.round(expectedOnlineAmount * 100);
    if (
      typeof paymentEntity?.amount === "number" &&
      paymentEntity.amount !== expectedAmountMinor
    ) {
      return NextResponse.json(
        { error: "Webhook payment amount does not match expected online charge." },
        { status: 400 }
      );
    }

    const expectedCurrency = (settings.currency || "INR").trim().toUpperCase();
    const webhookCurrency = (paymentEntity?.currency ?? orderEntity?.currency ?? "")
      .trim()
      .toUpperCase();
    if (webhookCurrency && webhookCurrency !== expectedCurrency) {
      return NextResponse.json(
        { error: "Webhook payment currency does not match store currency." },
        { status: 400 }
      );
    }

    if (
      orderRow.order_status === "cancelled" &&
      orderRow.payment_status !== "paid" &&
      orderRow.payment_status !== "partially_paid"
    ) {
      return NextResponse.json(
        { error: "Cannot verify payment for an already cancelled order." },
        { status: 409 }
      );
    }

    const gatewayPaymentId = paymentEntity?.id ?? `webhook-${eventId}`;
    const { data: verifyData, error: verifyError } = await admin.rpc(
      "verify_payment_and_confirm_order",
      {
        p_order_id: storeOrderId,
        p_gateway_order_id: gatewayOrderId ?? "",
        p_gateway_payment_id: gatewayPaymentId,
        p_webhook_event_id: eventId,
        p_transaction_reference: gatewayPaymentId,
      }
    );

    if (verifyError) {
      const status = verifyError.code === "P0001" ? 409 : 500;
      return NextResponse.json({ error: verifyError.message }, { status });
    }

    const result = verifyData as VerifyPaymentRpcResult;
    if (!result.already_verified && orderRow.customer_email_snapshot) {
      await sendPaymentConfirmationNotification({
        orderNumber: orderRow.order_number,
        customerName: orderRow.customer_name_snapshot,
        customerEmail: orderRow.customer_email_snapshot,
        totalAmount: orderRow.total_amount,
        codAdvanceAmount: partialCod ? Number(orderRow.cod_advance_amount) : undefined,
        codBalanceAmount: partialCod ? Number(orderRow.cod_balance_amount) : undefined,
        currency: settings.currency,
        paymentMethod: orderRow.payment_method,
        storeName: settings.store_name,
      });
    }

    return NextResponse.json({ received: true, processed: eventType, result });
  }

  if (eventType === "payment.failed") {
    const reason =
      paymentEntity?.error_description ||
      paymentEntity?.error_reason ||
      "Payment failed (Razorpay webhook)";

    const { data: failData, error: failError } = await admin.rpc(
      "mark_payment_failed_transactional",
      {
        p_order_id: storeOrderId,
        p_gateway_payment_id: paymentEntity?.id ?? null,
        p_webhook_event_id: eventId,
        p_reason: reason,
      }
    );

    if (failError) {
      return NextResponse.json({ error: failError.message }, { status: 500 });
    }

    await syncLocalCatalogChange("inventory_updated");

    return NextResponse.json({ received: true, processed: eventType, result: failData });
  }

  return NextResponse.json({ received: true, ignored: true, event: eventType });
}
