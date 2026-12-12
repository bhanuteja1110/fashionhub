import { NextResponse } from "next/server";
import { z } from "zod";
import { formatCurrency, isPartialCodOrder } from "@spread/shared";
import { requireOwnerApi } from "@/lib/owner-auth";

const orderIdSchema = z.string().uuid("Invalid order identifier.");

const codSettlementSchema = z.object({
  reference: z
    .string()
    .trim()
    .max(120)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

/**
 * Allows an owner to record Cash on Delivery collection strictly for COD orders.
 * SECURITY: Online `razorpay` payments can NEVER be manually marked paid here.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!orderIdSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid order identifier." }, { status: 400 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = codSettlementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid reference format." }, { status: 400 });
  }

  const { data: order } = await auth.supabase
    .from("orders")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  if (order.payment_method !== "cod") {
    return NextResponse.json(
      {
        error:
          "Online Razorpay payments cannot be marked paid manually. Settlement requires cryptographic payment or webhook verification.",
      },
      { status: 403 }
    );
  }

  if (order.order_status === "cancelled") {
    return NextResponse.json(
      { error: "Cannot mark payment collected on a cancelled order." },
      { status: 400 }
    );
  }

  const partialCod = isPartialCodOrder(order);
  if (partialCod && order.payment_status === "pending") {
    return NextResponse.json(
      {
        error:
          "The upfront online COD advance has not been verified yet. Wait for online payment verification before settling the COD delivery balance.",
      },
      { status: 400 }
    );
  }

  if (order.payment_status === "paid") {
    return NextResponse.json({ order_id: id, payment_status: "paid", already_paid: true });
  }

  const nowIso = new Date().toISOString();
  const codCollectibleAmount = partialCod
    ? Number(order.cod_balance_amount ?? 0)
    : Number(order.total_amount);

  const { error: orderErr } = await auth.supabase
    .from("orders")
    .update({ payment_status: "paid" })
    .eq("id", id);

  if (orderErr) {
    return NextResponse.json(
      { error: orderErr.message || "Failed to update order payment status." },
      { status: 400 }
    );
  }

  // Locate an existing COD payment row (never overwrite a verified Razorpay advance record)
  const { data: existingCodPayment } = await auth.supabase
    .from("payments")
    .select("id")
    .eq("order_id", id)
    .eq("payment_gateway", "cod")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const defaultReference = partialCod
    ? `COD-BAL-${order.order_number}`
    : `COD-${order.order_number}`;

  let paymentErr: { message?: string } | null = null;

  if (existingCodPayment) {
    const res = await auth.supabase
      .from("payments")
      .update({
        payment_status: "paid",
        transaction_reference: parsed.data.reference || defaultReference,
        verified_at: nowIso,
      })
      .eq("id", existingCodPayment.id);
    paymentErr = res.error;
  } else if (codCollectibleAmount > 0) {
    const res = await auth.supabase.from("payments").insert({
      order_id: id,
      payment_gateway: "cod",
      amount: codCollectibleAmount,
      payment_status: "paid",
      transaction_reference: parsed.data.reference || defaultReference,
      verified_at: nowIso,
    });
    paymentErr = res.error;
  }

  if (paymentErr) {
    // Roll back order payment_status to preserve orders <-> payments consistency
    await auth.supabase
      .from("orders")
      .update({ payment_status: order.payment_status })
      .eq("id", id);

    return NextResponse.json(
      { error: paymentErr.message || "Failed to record COD payment confirmation." },
      { status: 500 }
    );
  }

  const auditNote = partialCod
    ? parsed.data.reference
      ? `COD delivery balance (${formatCurrency(codCollectibleAmount)}) confirmed by owner (Ref: ${parsed.data.reference})`
      : `COD delivery balance (${formatCurrency(codCollectibleAmount)}) confirmed by owner`
    : parsed.data.reference
      ? `COD payment confirmed by owner (Ref: ${parsed.data.reference})`
      : "COD payment confirmed by owner";

  const { error: historyErr } = await auth.supabase
    .from("order_status_history")
    .insert({
      order_id: id,
      previous_status: order.order_status,
      new_status: order.order_status,
      note: auditNote,
      changed_by: auth.session.user.id,
    });

  if (historyErr) {
    console.error("[owner/api/orders/cod-payment] Failed to insert audit history:", historyErr);
  }

  return NextResponse.json({
    order_id: id,
    payment_status: "paid",
    verified_at: nowIso,
  });
}
