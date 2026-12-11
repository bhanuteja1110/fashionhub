import { NextResponse } from "next/server";
import { couponSchema } from "@spread/shared";
import { requireOwnerApi, requireOwnerOrStaffApi } from "@/lib/owner-auth";
import { getCouponsListData } from "@/lib/owner-data";

export async function GET() {
  const auth = await requireOwnerOrStaffApi();
  if (!auth.ok) return auth.response;

  const data = await getCouponsListData(auth.supabase);
  return NextResponse.json(data);
}

export async function POST(request: Request) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = couponSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid coupon configuration." },
      { status: 400 }
    );
  }

  const { data: coupon, error } = await auth.supabase
    .from("coupons")
    .insert({
      code: parsed.data.code,
      discount_type: parsed.data.discount_type,
      discount_value: parsed.data.discount_value,
      minimum_purchase: parsed.data.minimum_purchase,
      maximum_discount: parsed.data.maximum_discount ?? null,
      start_at: parsed.data.start_at ?? null,
      expires_at: parsed.data.expires_at ?? null,
      usage_limit: parsed.data.usage_limit ?? null,
      per_customer_limit: parsed.data.per_customer_limit,
      is_active: parsed.data.is_active,
    })
    .select("*")
    .single();

  if (error || !coupon) {
    const status = error?.code === "23505" ? 409 : 400;
    const message =
      error?.code === "23505"
        ? `Coupon code "${parsed.data.code}" already exists.`
        : error?.message || "Failed to create coupon.";
    return NextResponse.json({ error: message }, { status });
  }

  return NextResponse.json({ coupon }, { status: 201 });
}
