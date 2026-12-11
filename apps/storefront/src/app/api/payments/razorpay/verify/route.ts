import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  createSupabaseAdminClient,
  isRazorpayConfigured,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
  sendPaymentConfirmationNotification,
  type VerifyPaymentRpcResult,
} from "@spread/shared";
import { verifyRazorpayPaymentSignature } from "@spread/shared/payments";
import { getRequestSupabaseClient, getSafeErrorMessage } from "@/lib/supabase-helpers";
import { getStoreSettings } from "@/lib/storefront-data";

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
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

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

  // Verify order belongs to the authenticated user
  const { data: order } = await supabase
    .from("orders")
    .select("id, order_number, total_amount, customer_name_snapshot, customer_email_snapshot")
    .eq("id", order_id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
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

  const admin = createSupabaseAdminClient();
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
      currency: settings.currency,
      paymentMethod: "razorpay",
      storeName: settings.store_name,
    });
  }

  return NextResponse.json({ verified: true, result });
}
