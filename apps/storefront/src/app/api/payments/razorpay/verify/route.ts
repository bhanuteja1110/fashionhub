import { NextResponse, type NextRequest } from "next/server";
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
import { getStoreSettings } from "@/lib/storefront-data";
import {
  GUEST_ORDER_COOKIE_NAME,
  verifyGuestOrderFromCookieValue,
} from "@/lib/guest-order-access";

const verifySchema = z.object({
  order_id: z.string().uuid(),
  razorpay_order_id: z.string().trim().min(1),
  razorpay_payment_id: z.string().trim().min(1),
  razorpay_signature: z.string().trim().min(1),
});

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured() || !isSupabaseAdminConfigured() || !isRazorpayConfigured()) {
    return NextResponse.json(
      { error: "Payment verification service is not configured." },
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid verification payload." }, { status: 400 });
  }

  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Missing required Razorpay verification fields." },
      { status: 400 }
    );
  }

  const { order_id, razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;

  // Authorize either authenticated owner OR HMAC-signed guest order cookie
  const guestAccess = !user
    ? verifyGuestOrderFromCookieValue(
        request.cookies.get(GUEST_ORDER_COOKIE_NAME)?.value,
        order_id
      )
    : null;

  const authorizedUserId = user?.id ?? guestAccess?.userId ?? null;
  if (!authorizedUserId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const orderLookupClient = user ? supabase : admin;

  // Verify order belongs to the authorized customer
  const { data: order } = await orderLookupClient
    .from("orders")
    .select(
      "id, order_number, total_amount, cod_advance_amount, cod_balance_amount, payment_method, order_status, payment_status, customer_name_snapshot, customer_email_snapshot"
    )
    .eq("id", order_id)
    .eq("user_id", authorizedUserId)
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  const partialCod = isPartialCodOrder(order);

  if (order.payment_method !== "razorpay" && !partialCod) {
    return NextResponse.json(
      { error: "Razorpay verification is only valid for online or Partial COD advance orders." },
      { status: 400 }
    );
  }

  if (
    order.order_status === "cancelled" &&
    order.payment_status !== "paid" &&
    order.payment_status !== "partially_paid"
  ) {
    return NextResponse.json(
      { error: "Cannot verify payment for a cancelled order." },
      { status: 400 }
    );
  }

  // Bind razorpay_order_id strictly to the latest Razorpay payment row for this order (blocks cross-order replay)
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
      { error: "Payment order reference does not match this order." },
      { status: 400 }
    );
  }

  // Verify HMAC-SHA256 signature on the server
  const isSignatureValid = verifyRazorpayPaymentSignature({
    razorpayOrderId: razorpay_order_id,
    razorpayPaymentId: razorpay_payment_id,
    razorpaySignature: razorpay_signature,
  });

  if (!isSignatureValid) {
    return NextResponse.json(
      { error: "Payment signature verification failed." },
      { status: 400 }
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
    return NextResponse.json(
      { error: getSafeErrorMessage(verifyError, "Unable to confirm verified payment.") },
      { status: 400 }
    );
  }

  const result = verifyData as VerifyPaymentRpcResult;

  if (!result.already_verified && order.customer_email_snapshot) {
    const settings = await getStoreSettings();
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
  }

  return NextResponse.json({ verified: true, result });
}
