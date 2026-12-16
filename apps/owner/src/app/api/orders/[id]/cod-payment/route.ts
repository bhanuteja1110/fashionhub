import { NextResponse } from "next/server";
import { z } from "zod";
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
 * Allows an owner to atomically record Cash on Delivery collection strictly for COD orders.
 * SECURITY: Executed inside `settle_cod_payment_transactional` (owner/service_role only);
 * online `razorpay` payments can NEVER be manually marked paid here.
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

  const { data: result, error: rpcError } = await auth.supabase.rpc(
    "settle_cod_payment_transactional",
    {
      p_order_id: id,
      p_reference: parsed.data.reference,
      p_actor_id: auth.session.user.id,
    }
  );

  if (rpcError || !result) {
    const code = rpcError?.code ?? "";
    const status = code === "42501" ? 403 : code === "P0002" ? 404 : 400;
    const message =
      code === "42501" || code === "P0001" || code === "P0002" || code === "22023"
        ? rpcError?.message || "Unable to settle COD payment."
        : "Unable to record COD settlement. Please try again.";
    return NextResponse.json({ error: message }, { status });
  }

  return NextResponse.json({
    order_id: result.order_id,
    payment_status: result.payment_status,
    already_paid: result.already_paid,
    collectible_amount: result.collectible_amount,
    verified_at: result.settled_at,
  });
}
