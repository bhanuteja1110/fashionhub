import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { getOwnerUrl, isSupabaseConfigured, sanitizeRedirectPath } from "@spread/shared";
import { createOwnerServerClient } from "@/lib/supabase-server";

function resolveOwnerCallbackOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (forwardedHost && !/^localhost(:\d+)?$|^127\.0\.0\.1(:\d+)?$/i.test(forwardedHost)) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  const reqOrigin = request.nextUrl.origin;
  if (
    process.env.VERCEL === "1" &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqOrigin)
  ) {
    return getOwnerUrl();
  }
  return reqOrigin;
}

/**
 * Handles Supabase Auth PKCE callbacks (including owner password recovery links)
 * and exchanges `?code=` for a verified server cookie session before redirecting.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = resolveOwnerCallbackOrigin(request);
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
