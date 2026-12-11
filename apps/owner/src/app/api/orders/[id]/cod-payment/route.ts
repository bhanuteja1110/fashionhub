import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOwnerApi } from "@/lib/owner-auth";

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

  if (order.payment_status === "paid") {
    return NextResponse.json({ order_id: id, payment_status: "paid", already_paid: true });
  }

  const nowIso = new Date().toISOString();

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

  await auth.supabase
    .from("payments")
    .update({
      payment_status: "paid",
      transaction_reference: parsed.data.reference || `COD-${order.order_number}`,
      verified_at: nowIso,
    })
    .eq("order_id", id);

  return NextResponse.json({
    order_id: id,
    payment_status: "paid",
    verified_at: nowIso,
  });
}
