import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  createSupabaseAdminClient,
  isPartialCodOrder,
  isRazorpayConfigured,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
  sendPaymentConfirmationNotification,
  type VerifyPaymentRpcResult,
} from "@spread/shared";
import { verifyRazorpayPaymentSignature } from "@spread/shared/payments";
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

const verifySchema = z.object({
  order_id: z.string().uuid(),
  razorpay_order_id: z.string().trim().regex(/^order_[A-Za-z0-9]+$/),
  razorpay_payment_id: z.string().trim().regex(/^pay_[A-Za-z0-9]+$/),
  razorpay_signature: z.string().trim().regex(/^[0-9a-fA-F]{64}$/),
});

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured() || !isSupabaseAdminConfigured() || !isRazorpayConfigured()) {
    return NextResponse.json(
      { error: "Payment verification service is temporarily unavailable." },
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
      { error: "Invalid verification payload." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid or missing payment verification fields." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { order_id, razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;

  const guestAccess = !user
    ? verifyGuestOrderFromCookieValue(
        request.cookies.get(GUEST_ORDER_COOKIE_NAME)?.value,
        order_id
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
    .eq("id", order_id)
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
      { error: "Online payment verification is not applicable to this order." },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  if (
    order.order_status === "cancelled" &&
    order.payment_status !== "paid" &&
    order.payment_status !== "partially_paid" &&
    order.payment_status !== "failed"
  ) {
    return NextResponse.json(
      {
        error: `Order ${order.order_number} has already been cancelled. Please check your order status or contact support.`,
      },
      { status: 409, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data: latestPayment, error: paymentLookupError } = await admin
    .from("payments")
    .select("id, gateway_order_id, payment_status")
    .eq("order_id", order_id)
    .eq("payment_gateway", "razorpay")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (
    paymentLookupError ||
    !latestPayment?.gateway_order_id ||
    latestPayment.gateway_order_id !== razorpay_order_id
  ) {
    return NextResponse.json(
      {
        error: `We couldn't confirm your payment for order ${order.order_number} yet. Please check your order status before trying again.`,
      },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const isSignatureValid = verifyRazorpayPaymentSignature({
    razorpayOrderId: razorpay_order_id,
    razorpayPaymentId: razorpay_payment_id,
    razorpaySignature: razorpay_signature,
  });

  if (!isSignatureValid) {
    return NextResponse.json(
      {
        error: `We couldn't confirm your payment for order ${order.order_number} yet. Please check your order status before trying again.`,
      },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const { data: verifyData, error: verifyError } = await admin.rpc(
    "verify_payment_and_confirm_order",
    {
      p_order_id: order_id,
      p_gateway_order_id: razorpay_order_id,
      p_gateway_payment_id: razorpay_payment_id,
      p_transaction_reference: razorpay_payment_id,
    }
  );

  if (verifyError || !verifyData) {
    const rawMsg = verifyError?.message || "";
    if (verifyError?.code === "P0001" && rawMsg.toLowerCase().includes("manual refund required")) {
      return NextResponse.json(
        {
          error: `Your payment (${razorpay_payment_id}) was received for order ${order.order_number}, which could not be confirmed because an item went out of stock. Our team will process an automatic refund shortly.`,
          needs_refund: true,
          order_number: order.order_number,
        },
        { status: 409, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        error: getSafeErrorMessage(
          verifyError,
          `We couldn't confirm your payment for order ${order.order_number} yet. Please check your order status before trying again.`
        ),
      },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const result = verifyData as VerifyPaymentRpcResult;

  if (order.order_status === "cancelled") {
    await syncLocalCatalogChange("inventory_updated");
  }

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

  return NextResponse.json({ verified: true, result }, { headers: PRIVATE_NO_STORE_HEADERS });
}
