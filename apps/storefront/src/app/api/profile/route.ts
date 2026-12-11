import { NextResponse, type NextRequest } from "next/server";
import {
  ensureE164Prefix,
  isSupabaseConfigured,
  profileUpdateSchema,
} from "@spread/shared";
import { getRequestSupabaseClient, getSafeErrorMessage } from "@/lib/supabase-helpers";
import { getUserProfile } from "@/lib/storefront-data";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ profile: null });
  }

  const supabase = await getRequestSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ profile: null });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const profile = await getUserProfile(user.id);
  return NextResponse.json({ profile });
}

export async function PATCH(request: NextRequest) {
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

  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid profile data." },
      { status: 400 }
    );
  }

  const bodyObj =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const isPhoneAuth = Boolean(user.phone);
  const updatePayload: {
    full_name: string;
    email?: string;
    phone?: string | null;
    avatar_url?: string | null;
  } = {
    full_name: parsed.data.full_name,
  };

  if (isPhoneAuth) {
    if ("email" in bodyObj) {
      updatePayload.email = parsed.data.email ?? "";
    }
    const verifiedPhone = ensureE164Prefix(user.phone);
    if (verifiedPhone) {
      updatePayload.phone = verifiedPhone;
    }
  } else if ("phone" in bodyObj) {
    updatePayload.phone = parsed.data.phone;
  }

  if ("avatar_url" in bodyObj) {
    updatePayload.avatar_url = parsed.data.avatar_url;
  }

  // SECURITY: Explicitly allow ONLY profile contact fields — NEVER role!
  const { data, error } = await supabase
    .from("profiles")
    .update(updatePayload)
    .eq("id", user.id)
    .select("id, full_name, email, phone, avatar_url, role, created_at, updated_at")
    .single();

  if (error) {
    return NextResponse.json(
      { error: getSafeErrorMessage(error, "Unable to update profile.") },
      { status: 400 }
    );
  }

  return NextResponse.json({ profile: data });
}
