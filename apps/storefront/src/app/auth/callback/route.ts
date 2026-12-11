import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured, sanitizeRedirectPath } from "@spread/shared";
import { getRequestSupabaseClient } from "@/lib/supabase-helpers";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const safeNext = sanitizeRedirectPath(searchParams.get("next"), "/");

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${origin}/login`);
  }

  if (code) {
    const supabase = await getRequestSupabaseClient();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(`${origin}${safeNext}`);
      }
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
