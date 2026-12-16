import { NextResponse } from "next/server";
import { z } from "zod";
import { couponSchema, couponUpdateSchema } from "@spread/shared";
import { requireOwnerApi } from "@/lib/owner-auth";

const couponIdSchema = z.string().uuid("Invalid coupon identifier.");

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!couponIdSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid coupon identifier." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const { data: existing } = await auth.supabase
    .from("coupons")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Coupon not found." }, { status: 404 });
  }

  const partialParsed = couponUpdateSchema.safeParse(body);
  if (!partialParsed.success) {
    return NextResponse.json(
      { error: partialParsed.error.issues[0]?.message || "Invalid coupon update." },
      { status: 400 }
    );
  }

  // Merge with existing values and run full refined validation (percentage <= 100, expires > start)
  const merged = {
    code: partialParsed.data.code ?? existing.code,
    discount_type: partialParsed.data.discount_type ?? existing.discount_type,
    discount_value: partialParsed.data.discount_value ?? existing.discount_value,
    minimum_purchase: partialParsed.data.minimum_purchase ?? existing.minimum_purchase,
    maximum_discount:
      partialParsed.data.maximum_discount !== undefined
        ? partialParsed.data.maximum_discount
        : existing.maximum_discount,
    start_at:
      partialParsed.data.start_at !== undefined ? partialParsed.data.start_at : existing.start_at,
    expires_at:
      partialParsed.data.expires_at !== undefined
        ? partialParsed.data.expires_at
        : existing.expires_at,
    usage_limit:
      partialParsed.data.usage_limit !== undefined
        ? partialParsed.data.usage_limit
        : existing.usage_limit,
    per_customer_limit: partialParsed.data.per_customer_limit ?? existing.per_customer_limit,
    is_active: partialParsed.data.is_active ?? existing.is_active,
  };

  const fullParsed = couponSchema.safeParse(merged);
  if (!fullParsed.success) {
    return NextResponse.json(
      { error: fullParsed.error.issues[0]?.message || "Invalid coupon constraints." },
      { status: 400 }
    );
  }

  const { data: updated, error } = await auth.supabase
    .from("coupons")
    .update({
      code: fullParsed.data.code,
      discount_type: fullParsed.data.discount_type,
      discount_value: fullParsed.data.discount_value,
      minimum_purchase: fullParsed.data.minimum_purchase,
      maximum_discount: fullParsed.data.maximum_discount ?? null,
      start_at: fullParsed.data.start_at ?? null,
      expires_at: fullParsed.data.expires_at ?? null,
      usage_limit: fullParsed.data.usage_limit ?? null,
      per_customer_limit: fullParsed.data.per_customer_limit,
      is_active: fullParsed.data.is_active,
    })
    .eq("id", id)
    .select("*")
    .single();

  if (error || !updated) {
    const status = error?.code === "23505" ? 409 : 400;
    const message =
      error?.code === "23505"
        ? `Coupon code "${fullParsed.data.code}" already exists.`
        : error?.message || "Failed to update coupon.";
    return NextResponse.json({ error: message }, { status });
  }

  return NextResponse.json({ coupon: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!couponIdSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid coupon identifier." }, { status: 400 });
  }

  const { error } = await auth.supabase.from("coupons").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: "Failed to delete coupon." }, { status: 400 });
  }

  return NextResponse.json({ deleted: true, id });
}
