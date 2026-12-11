import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@spread/shared";
import { createOwnerServerClient } from "@/lib/supabase-server";

export async function POST() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true });
  }

  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);
  await supabase.auth.signOut();

  return NextResponse.json({ ok: true });
}
