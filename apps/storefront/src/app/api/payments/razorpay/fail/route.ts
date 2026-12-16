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

const failSchema = z.object({
  order_id: z.string().uuid(),
  gateway_payment_id: z
    .string()
    .trim()
    .regex(/^pay_[A-Za-z0-9]+$/)
    .optional()
    .nullable(),
  reason: z.string().trim().max(300).optional(),
});

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured() || !isSupabaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Payment service is temporarily unavailable." },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS }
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const parsed = failSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid order identifier is required." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const guestAccess = !user
    ? verifyGuestOrderFromCookieValue(
        request.cookies.get(GUEST_ORDER_COOKIE_NAME)?.value,
        parsed.data.order_id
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
  const orderLookupClient = user ? supabase : admin;

  const { data: order } = await orderLookupClient
    .from("orders")
    .select(
      "id, order_number, total_amount, cod_advance_amount, cod_balance_amount, payment_method, order_status, payment_status, customer_name_snapshot, customer_email_snapshot"
    )
    .eq("id", parsed.data.order_id)
    .eq("user_id", authorizedUserId)
    .maybeSingle();

  if (!order) {
    return NextResponse.json(
      { error: "Order not found." },
      { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const partialCod = isPartialCodOrder(order);

  if (order.payment_method !== "razorpay" && !partialCod) {
    return NextResponse.json(
      { error: "Online payment failure updates only apply to online payment orders." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  if (order.payment_status === "paid" || order.payment_status === "partially_paid") {
    return NextResponse.json(
      {
        recovered_paid: true,
        result: {
          order_id: order.id,
          order_number: order.order_number,
          order_status: order.order_status,
          payment_status: order.payment_status,
          ignored_already_paid: true,
        },
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  if (order.order_status === "cancelled" && order.payment_status === "failed") {
    return NextResponse.json(
      {
        already_failed: true,
        result: {
          order_id: order.id,
          order_number: order.order_number,
          order_status: "cancelled",
          payment_status: "failed",
          stock_restored: false,
          ignored_already_paid: false,
        },
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  if (order.order_status !== "pending") {
    return NextResponse.json(
      { error: "Only pending orders awaiting payment can be cancelled." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  // Reconcile against Razorpay first in case payment succeeded despite modal close / timeout
  if (isRazorpayConfigured()) {
    const { data: latestPayment } = await admin
      .from("payments")
      .select("gateway_order_id")
      .eq("order_id", order.id)
      .eq("payment_gateway", "razorpay")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestPayment?.gateway_order_id) {
      try {
        const expectedMinor = Math.round(getOrderOnlinePayableAmount(order) * 100);
        const gatewayPayments = await fetchRazorpayOrderPayments(latestPayment.gateway_order_id);
        const captured = gatewayPayments.find(
          (p) =>
            p.status === "captured" &&
            p.order_id === latestPayment.gateway_order_id &&
            p.amount === expectedMinor
        );

        if (captured) {
          const { data: verifyData, error: verifyErr } = await admin.rpc(
            "verify_payment_and_confirm_order",
            {
              p_order_id: order.id,
              p_gateway_order_id: latestPayment.gateway_order_id,
              p_gateway_payment_id: captured.id,
              p_transaction_reference: captured.id,
            }
          );

          if (!verifyErr && verifyData) {
            const verified = verifyData as VerifyPaymentRpcResult;
            if (!verified.already_verified && order.customer_email_snapshot) {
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

            return NextResponse.json(
              { recovered_paid: true, result: verified },
              { headers: PRIVATE_NO_STORE_HEADERS }
            );
          }
        }
      } catch {
        // Proceed with cancellation if Razorpay API check fails transiently or in test harness
      }
    }
  }

  const { data, error } = await admin.rpc("mark_payment_failed_transactional", {
    p_order_id: parsed.data.order_id,
    p_gateway_payment_id: parsed.data.gateway_payment_id ?? null,
    p_reason: parsed.data.reason || "Online payment cancelled or failed by customer",
  });

  if (error) {
    return NextResponse.json(
      { error: getSafeErrorMessage(error, "Unable to update payment status.") },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  await syncLocalCatalogChange("inventory_updated");

  return NextResponse.json({ result: data }, { headers: PRIVATE_NO_STORE_HEADERS });
}
