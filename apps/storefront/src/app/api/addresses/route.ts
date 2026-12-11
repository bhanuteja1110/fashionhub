import { NextResponse, type NextRequest } from "next/server";
import { addressSchema, isSupabaseConfigured } from "@spread/shared";
import { getRequestSupabaseClient, getSafeErrorMessage } from "@/lib/supabase-helpers";
import { getUserAddresses } from "@/lib/storefront-data";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ addresses: [] });
  }

  const supabase = await getRequestSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ addresses: [] });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const addresses = await getUserAddresses(user.id);
  return NextResponse.json({ addresses });
}

export async function POST(request: NextRequest) {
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const parsed = addressSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Please check your address fields." },
      { status: 400 }
    );
  }

  // If this is the user's very first address, make it default automatically
  const existing = await getUserAddresses(user.id);
  const shouldBeDefault = parsed.data.is_default || existing.length === 0;

  const { data, error } = await supabase
    .from("addresses")
    .insert({
      user_id: user.id,
      full_name: parsed.data.full_name,
      phone: parsed.data.phone,
      address_line_1: parsed.data.address_line_1,
      address_line_2: parsed.data.address_line_2,
      locality: parsed.data.locality,
      city: parsed.data.city,
      state: parsed.data.state,
      postal_code: parsed.data.postal_code,
      country: parsed.data.country,
      is_default: shouldBeDefault,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: getSafeErrorMessage(error, "Unable to save address.") },
      { status: 400 }
    );
  }

  const addresses = await getUserAddresses(user.id);
  return NextResponse.json({ address: data, addresses }, { status: 201 });
}
