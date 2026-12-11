import { NextResponse, type NextRequest } from "next/server";
import {
  createSupabaseAdminClient,
  isRazorpayWebhookConfigured,
  isSupabaseAdminConfigured,
  sendPaymentConfirmationNotification,
  type Json,
  type VerifyPaymentRpcResult,
} from "@spread/shared";
import { verifyRazorpayWebhookSignature } from "@spread/shared/payments";
import { getStoreSettings } from "@/lib/storefront-data";

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        notes?: Record<string, string>;
        error_description?: string;
        error_reason?: string;
      };
    };
    order?: {
      entity?: {
        id?: string;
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

  // Resolve SPREAD order_id via payment notes or gateway_order_id lookup
  const gatewayOrderId = paymentEntity?.order_id ?? orderEntity?.id ?? null;
  let spreadOrderId =
    paymentEntity?.notes?.order_id ?? orderEntity?.notes?.order_id ?? null;

  if (!spreadOrderId && gatewayOrderId) {
    const { data: paymentRow } = await admin
      .from("payments")
      .select("order_id")
      .eq("gateway_order_id", gatewayOrderId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    spreadOrderId = paymentRow?.order_id ?? null;
  }

  if (!spreadOrderId) {
    return NextResponse.json({ received: true, ignored: true, reason: "Order reference not found." });
  }

  if (eventType === "payment.captured" || eventType === "order.paid") {
    const gatewayPaymentId = paymentEntity?.id ?? `webhook-${eventId}`;
    const { data: verifyData, error: verifyError } = await admin.rpc(
      "verify_payment_and_confirm_order",
      {
        p_order_id: spreadOrderId,
        p_gateway_order_id: gatewayOrderId ?? "",
        p_gateway_payment_id: gatewayPaymentId,
        p_webhook_event_id: eventId,
        p_transaction_reference: gatewayPaymentId,
      }
    );

    if (verifyError) {
      return NextResponse.json({ error: verifyError.message }, { status: 500 });
    }

    const result = verifyData as VerifyPaymentRpcResult;
    if (!result.already_verified) {
      const { data: orderRow } = await admin
        .from("orders")
        .select("order_number, total_amount, customer_name_snapshot, customer_email_snapshot")
        .eq("id", spreadOrderId)
        .maybeSingle();

      if (orderRow?.customer_email_snapshot) {
        const settings = await getStoreSettings();
        await sendPaymentConfirmationNotification({
          orderNumber: orderRow.order_number,
          customerName: orderRow.customer_name_snapshot,
          customerEmail: orderRow.customer_email_snapshot,
          totalAmount: orderRow.total_amount,
          currency: settings.currency,
          paymentMethod: "razorpay",
          storeName: settings.store_name,
        });
      }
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
        p_order_id: spreadOrderId,
        p_gateway_payment_id: paymentEntity?.id ?? null,
        p_webhook_event_id: eventId,
        p_reason: reason,
      }
    );

    if (failError) {
      return NextResponse.json({ error: failError.message }, { status: 500 });
    }

    return NextResponse.json({ received: true, processed: eventType, result: failData });
  }

  return NextResponse.json({ received: true, ignored: true, event: eventType });
}
