import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { addressSchema, isSupabaseConfigured } from "@spread/shared";
import { getRequestSupabaseClient, getSafeErrorMessage } from "@/lib/supabase-helpers";
import { getUserAddresses } from "@/lib/storefront-data";

const addressIdSchema = z.string().uuid("Invalid address identifier.");

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Store backend is not configured yet." }, { status: 503 });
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

  const { id } = await context.params;
  if (!addressIdSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid address identifier." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  // Allow quick "set as default" partial update OR full address update
  const record = body as Record<string, unknown>;
  const isDefaultOnly =
    Object.keys(record).length === 1 && typeof record.is_default === "boolean";

  if (isDefaultOnly) {
    const { data, error } = await supabase
      .from("addresses")
      .update({ is_default: Boolean(record.is_default) })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json(
        { error: getSafeErrorMessage(error, "Unable to update default address.") },
        { status: error ? 400 : 404 }
      );
    }

    const addresses = await getUserAddresses(user.id);
    return NextResponse.json({ address: data, addresses });
  }

  const parsed = addressSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Please check your address details." },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from("addresses")
    .update({
      full_name: parsed.data.full_name,
      phone: parsed.data.phone,
      address_line_1: parsed.data.address_line_1,
      address_line_2: parsed.data.address_line_2,
      locality: parsed.data.locality,
      city: parsed.data.city,
      state: parsed.data.state,
      postal_code: parsed.data.postal_code,
      country: parsed.data.country,
      is_default: parsed.data.is_default,
    })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json(
      { error: getSafeErrorMessage(error, "Unable to update address.") },
      { status: error ? 400 : 404 }
    );
  }

  const addresses = await getUserAddresses(user.id);
  return NextResponse.json({ address: data, addresses });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Store backend is not configured yet." }, { status: 503 });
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

  const { id } = await context.params;
  if (!addressIdSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid address identifier." }, { status: 400 });
  }

  const { error } = await supabase
    .from("addresses")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json(
      { error: getSafeErrorMessage(error, "Unable to delete address.") },
      { status: 400 }
    );
  }

  const addresses = await getUserAddresses(user.id);
  return NextResponse.json({ addresses });
}
