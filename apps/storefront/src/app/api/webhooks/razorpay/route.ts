import { createHash } from "node:crypto";
import { after, NextResponse, type NextRequest } from "next/server";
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
import { getStoreSettingsUncached } from "@/lib/storefront-data";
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

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STALE_PROCESSING_MS = 60_000;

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

  const eventType = (parsedPayload.event ?? "unknown").trim() || "unknown";
  const paymentEntity = parsedPayload.payload?.payment?.entity;
  const orderEntity = parsedPayload.payload?.order?.entity;

  const headerEventId = request.headers.get("x-razorpay-event-id")?.trim();
  const payloadHash = createHash("sha256").update(rawBody).digest("hex").slice(0, 24);
  const eventId =
    headerEventId ||
    (paymentEntity?.id
      ? `${eventType}:${paymentEntity.id}`
      : orderEntity?.id
        ? `${eventType}:${orderEntity.id}`
        : `${eventType}:hash:${payloadHash}`);

  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  // Retry-safe webhook deduplication: claim event as "processing" first;
  // only skip as duplicate if an earlier delivery reached "processed".
  const { error: insertEventError } = await admin.from("webhook_events").insert({
    gateway: "razorpay",
    event_id: eventId,
    event_type: eventType,
    payload: parsedPayload as unknown as Json,
    status: "processing",
    attempts: 1,
    received_at: nowIso,
    last_attempted_at: nowIso,
    processed_at: null,
  });

  if (insertEventError) {
    if (insertEventError.code !== "23505") {
      return NextResponse.json({ error: "Failed to record webhook event." }, { status: 500 });
    }

    const { data: existingEvent, error: fetchExistingError } = await admin
      .from("webhook_events")
      .select("id, status, attempts, last_attempted_at, processed_at")
      .eq("event_id", eventId)
      .maybeSingle();

    if (fetchExistingError || !existingEvent) {
      return NextResponse.json(
        { error: "Unable to inspect webhook event delivery state." },
        { status: 500 }
      );
    }

    if (existingEvent.status === "processed" || existingEvent.processed_at) {
      return NextResponse.json({ received: true, duplicate: true });
    }

    const lastAttemptMs = Date.parse(existingEvent.last_attempted_at);
    const isFreshInFlight =
      existingEvent.status === "processing" &&
      Number.isFinite(lastAttemptMs) &&
      Date.now() - lastAttemptMs < STALE_PROCESSING_MS;

    if (isFreshInFlight) {
      return NextResponse.json(
        { error: "Webhook event is currently being processed." },
        { status: 503 }
      );
    }

    const { data: claimedRetry, error: claimError } = await admin
      .from("webhook_events")
      .update({
        status: "processing",
        attempts: existingEvent.attempts + 1,
        last_attempted_at: nowIso,
        last_error: null,
        payload: parsedPayload as unknown as Json,
      })
      .eq("id", existingEvent.id)
      .eq("status", existingEvent.status)
      .select("id")
      .maybeSingle();

    if (claimError || !claimedRetry) {
      return NextResponse.json(
        { error: "Concurrent webhook processing conflict." },
        { status: 503 }
      );
    }
  }

  async function markEventProcessed() {
    await admin
      .from("webhook_events")
      .update({
        status: "processed",
        processed_at: new Date().toISOString(),
        last_error: null,
      })
      .eq("event_id", eventId);
  }

  async function markEventFailed(message: string) {
    await admin
      .from("webhook_events")
      .update({
        status: "failed",
        last_error: message.slice(0, 500),
        processed_at: null,
      })
      .eq("event_id", eventId);
  }

  try {
    // Resolve Famous Fashion Hub order_id via payment/order notes or gateway_order_id lookup
    const gatewayOrderId = paymentEntity?.order_id ?? orderEntity?.id ?? null;
    const rawNoteOrderId =
      paymentEntity?.notes?.order_id?.trim() ?? orderEntity?.notes?.order_id?.trim() ?? null;
    let storeOrderId = rawNoteOrderId && UUID_REGEX.test(rawNoteOrderId) ? rawNoteOrderId : null;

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
      await markEventProcessed();
      return NextResponse.json({
        received: true,
        ignored: true,
        reason: "Order reference not found.",
      });
    }

    if (eventType === "payment.captured" || eventType === "order.paid") {
      const [{ data: orderRow, error: orderFetchError }, settings, { data: latestPayment, error: payFetchError }] =
        await Promise.all([
          admin
            .from("orders")
            .select(
              "id, order_number, total_amount, cod_advance_amount, cod_balance_amount, payment_method, order_status, payment_status, customer_name_snapshot, customer_email_snapshot"
            )
            .eq("id", storeOrderId)
            .maybeSingle(),
          getStoreSettingsUncached(),
          admin
            .from("payments")
            .select("id, gateway_order_id")
            .eq("order_id", storeOrderId)
            .eq("payment_gateway", "razorpay")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);

      if (orderFetchError || payFetchError) {
        await markEventFailed("Database lookup failed while validating webhook order.");
        return NextResponse.json(
          { error: "Temporary database error while processing webhook." },
          { status: 500 }
        );
      }

      if (!orderRow) {
        await markEventProcessed();
        return NextResponse.json({
          received: true,
          ignored: true,
          reason: "Order not found.",
        });
      }

      const partialCod = isPartialCodOrder(orderRow);

      if (orderRow.payment_method !== "razorpay" && !partialCod) {
        const msg = "Webhook payment event received for non-Razorpay order.";
        await markEventFailed(msg);
        return NextResponse.json({ error: msg }, { status: 400 });
      }

      if (
        latestPayment?.gateway_order_id &&
        gatewayOrderId &&
        latestPayment.gateway_order_id !== gatewayOrderId
      ) {
        const msg = "Webhook gateway order ID does not match order payment record.";
        await markEventFailed(msg);
        return NextResponse.json({ error: msg }, { status: 400 });
      }

      const expectedOnlineAmount = getOrderOnlinePayableAmount(orderRow);
      const expectedAmountMinor = Math.round(expectedOnlineAmount * 100);
      const reportedAmountMinor =
        typeof paymentEntity?.amount === "number"
          ? paymentEntity.amount
          : typeof orderEntity?.amount === "number"
            ? orderEntity.amount
            : null;

      if (reportedAmountMinor !== null && reportedAmountMinor !== expectedAmountMinor) {
        const msg = "Webhook payment amount does not match expected online charge.";
        await markEventFailed(msg);
        return NextResponse.json({ error: msg }, { status: 400 });
      }

      const expectedCurrency = (settings.currency || "INR").trim().toUpperCase();
      const webhookCurrency = (paymentEntity?.currency ?? orderEntity?.currency ?? "")
        .trim()
        .toUpperCase();
      if (webhookCurrency && webhookCurrency !== expectedCurrency) {
        const msg = "Webhook payment currency does not match store currency.";
        await markEventFailed(msg);
        return NextResponse.json({ error: msg }, { status: 400 });
      }

      if (
        orderRow.order_status === "cancelled" &&
        orderRow.payment_status !== "paid" &&
        orderRow.payment_status !== "partially_paid" &&
        orderRow.payment_status !== "failed"
      ) {
        const msg = "Cannot verify payment for an already cancelled order.";
        await markEventFailed(msg);
        return NextResponse.json({ error: msg }, { status: 409 });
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
        const msg =
          status === 409
            ? verifyError.message || "Order state conflict during webhook verification."
            : "Temporary verification error.";
        await markEventFailed(msg);
        return NextResponse.json({ error: msg }, { status });
      }

      await markEventProcessed();

      if (orderRow.order_status === "cancelled") {
        await syncLocalCatalogChange("inventory_updated");
      }

      const result = verifyData as VerifyPaymentRpcResult;
      if (!result.already_verified && orderRow.customer_email_snapshot) {
        after(async () => {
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
        });
      }

      return NextResponse.json({ received: true, processed: eventType, result });
    }

    if (eventType === "payment.failed") {
      // Ignore failed webhook events belonging to another gateway order or already-paid orders
      const [{ data: orderRow, error: orderErr }, { data: latestPayment, error: payErr }] =
        await Promise.all([
          admin
            .from("orders")
            .select("id, order_status, payment_status")
            .eq("id", storeOrderId)
            .maybeSingle(),
          admin
            .from("payments")
            .select("id, gateway_order_id")
            .eq("order_id", storeOrderId)
            .eq("payment_gateway", "razorpay")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);

      if (orderErr || payErr) {
        await markEventFailed("Database lookup failed while checking failed payment order.");
        return NextResponse.json({ error: "Temporary database error." }, { status: 500 });
      }

      if (!orderRow) {
        await markEventProcessed();
        return NextResponse.json({
          received: true,
          ignored: true,
          reason: "Order not found.",
        });
      }

      if (
        latestPayment?.gateway_order_id &&
        gatewayOrderId &&
        latestPayment.gateway_order_id !== gatewayOrderId
      ) {
        await markEventProcessed();
        return NextResponse.json({
          received: true,
          ignored: true,
          reason: "Stale gateway order failure ignored.",
        });
      }

      if (
        orderRow.payment_status === "paid" ||
        orderRow.payment_status === "partially_paid"
      ) {
        await markEventProcessed();
        return NextResponse.json({
          received: true,
          ignored: true,
          reason: "Order is already paid.",
        });
      }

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
        const status = failError.code === "P0001" ? 409 : 500;
        await markEventFailed(failError.message || "Payment failure RPC error.");
        return NextResponse.json({ error: "Failed to record payment failure." }, { status });
      }

      await markEventProcessed();
      await syncLocalCatalogChange("inventory_updated");

      return NextResponse.json({ received: true, processed: eventType, result: failData });
    }

    await markEventProcessed();
    return NextResponse.json({ received: true, ignored: true, event: eventType });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unhandled webhook processing error.";
    await markEventFailed(message);
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
