import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  createSupabaseAdminClient,
  getOrderOnlinePayableAmount,
  isPartialCodOrder,
  isRazorpayConfigured,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
  sendPaymentConfirmationNotification,
  type VerifyPaymentRpcResult,
} from "@spread/shared";
import { fetchRazorpayOrderPayments } from "@spread/shared/payments";
import { getRequestSupabaseClient, getSafeErrorMessage } from "@/lib/supabase-helpers";
import { getStoreSettingsUncached } from "@/lib/storefront-data";
import { syncLocalCatalogChange } from "@/lib/catalog-sync-server";
import {
  GUEST_ORDER_COOKIE_NAME,
  verifyGuestOrderFromCookieValue,
} from "@/lib/guest-order-access";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

const orderIdSchema = z.string().uuid();

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured() || !isSupabaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Order status service is temporarily unavailable." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const rawOrderId = request.nextUrl.searchParams.get("order_id")?.trim() ?? "";
  if (!orderIdSchema.safeParse(rawOrderId).success) {
    return NextResponse.json(
      { error: "Valid order identifier is required." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const supabase = await getRequestSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Store backend unavailable." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const guestAccess = !user
    ? verifyGuestOrderFromCookieValue(
        request.cookies.get(GUEST_ORDER_COOKIE_NAME)?.value,
        rawOrderId
      )
    : null;

  const authorizedUserId = user?.id ?? guestAccess?.userId ?? null;
  if (!authorizedUserId) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const admin = createSupabaseAdminClient();
  const lookupClient = user ? supabase : admin;

  const { data: order } = await lookupClient
    .from("orders")
    .select(
      "id, order_number, total_amount, cod_advance_amount, cod_balance_amount, payment_method, order_status, payment_status, customer_name_snapshot, customer_email_snapshot"
    )
    .eq("id", rawOrderId)
    .eq("user_id", authorizedUserId)
    .maybeSingle();

  if (!order) {
    return NextResponse.json(
      { error: "Order not found." },
      { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const partialCod = isPartialCodOrder(order);
  const needsOnlineReconciliation =
    (order.payment_method === "razorpay" || partialCod) &&
    (order.payment_status === "pending" || order.payment_status === "failed");

  if (!needsOnlineReconciliation || !isRazorpayConfigured()) {
    return NextResponse.json(
      {
        order_id: order.id,
        order_number: order.order_number,
        order_status: order.order_status,
        payment_status: order.payment_status,
        reconciled: false,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data: latestPayment } = await admin
    .from("payments")
    .select("gateway_order_id")
    .eq("order_id", order.id)
    .eq("payment_gateway", "razorpay")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!latestPayment?.gateway_order_id) {
    return NextResponse.json(
      {
        order_id: order.id,
        order_number: order.order_number,
        order_status: order.order_status,
        payment_status: order.payment_status,
        reconciled: false,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  try {
    const gatewayPayments = await fetchRazorpayOrderPayments(latestPayment.gateway_order_id);
    const expectedAmountMinor = Math.round(getOrderOnlinePayableAmount(order) * 100);
    const capturedPayment = gatewayPayments.find(
      (p) =>
        p.status === "captured" &&
        p.order_id === latestPayment.gateway_order_id &&
        p.amount === expectedAmountMinor
    );

    if (capturedPayment) {
      const { data: verifyData, error: verifyError } = await admin.rpc(
        "verify_payment_and_confirm_order",
        {
          p_order_id: order.id,
          p_gateway_order_id: latestPayment.gateway_order_id,
          p_gateway_payment_id: capturedPayment.id,
          p_transaction_reference: capturedPayment.id,
        }
      );

      if (verifyError) {
        if (verifyError.code === "P0001") {
          return NextResponse.json(
            {
              error: `Payment ${capturedPayment.id} was received for cancelled order ${order.order_number}, which is currently out of stock. Please contact support for assistance.`,
              order_id: order.id,
              order_number: order.order_number,
              order_status: order.order_status,
              payment_status: order.payment_status,
              needs_refund: true,
              reconciled: false,
            },
            { status: 409, headers: PRIVATE_NO_STORE_HEADERS }
          );
        }

        return NextResponse.json(
          { error: getSafeErrorMessage(verifyError, "Unable to confirm your payment yet.") },
          { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
        );
      }

      const result = verifyData as VerifyPaymentRpcResult;
      if (!result.already_verified && order.customer_email_snapshot) {
        const settings = await getStoreSettingsUncached();
        after(async () => {
          await sendPaymentConfirmationNotification({
            orderNumber: order.order_number,
            customerName: order.customer_name_snapshot,
            customerEmail: order.customer_email_snapshot,
            totalAmount: order.total_amount,
            codAdvanceAmount: partialCod ? Number(order.cod_advance_amount) : undefined,
            codBalanceAmount: partialCod ? Number(order.cod_balance_amount) : undefined,
            currency: settings.currency,
            paymentMethod: order.payment_method,
            storeName: settings.store_name,
          });
        });
      }

      if (order.order_status === "cancelled") {
        await syncLocalCatalogChange("inventory_updated");
      }

      return NextResponse.json(
        {
          order_id: result.order_id,
          order_number: result.order_number,
          order_status: result.order_status,
          payment_status: result.payment_status,
          reconciled: true,
        },
        { headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const authorizedPayment = gatewayPayments.find(
      (p) => p.status === "authorized" && p.order_id === latestPayment.gateway_order_id
    );

    return NextResponse.json(
      {
        order_id: order.id,
        order_number: order.order_number,
        order_status: order.order_status,
        payment_status: order.payment_status,
        payment_in_progress: Boolean(authorizedPayment),
        reconciled: false,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      {
        order_id: order.id,
        order_number: order.order_number,
        order_status: order.order_status,
        payment_status: order.payment_status,
        reconciled: false,
        warning: getSafeErrorMessage(err, "Unable to reach payment gateway right now."),
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
