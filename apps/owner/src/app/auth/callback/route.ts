import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured, sanitizeRedirectPath } from "@spread/shared";
import { createOwnerServerClient } from "@/lib/supabase-server";

/**
 * Handles Supabase Auth PKCE callbacks (including owner password recovery links)
 * and exchanges `?code=` for a verified server cookie session before redirecting.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const safeNext = sanitizeRedirectPath(searchParams.get("next"), "/dashboard");

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${origin}/login`);
  }

  if (code) {
    const cookieStore = await cookies();
    const supabase = createOwnerServerClient(cookieStore);
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${safeNext}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
