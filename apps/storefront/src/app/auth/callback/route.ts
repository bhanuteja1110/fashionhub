import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { getStoreUrl, isSupabaseConfigured, sanitizeRedirectPath } from "@spread/shared";
import { getRequestSupabaseClient } from "@/lib/supabase-helpers";

const VALID_EMAIL_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "recovery",
  "invite",
  "magiclink",
  "email_change",
  "email",
]);

function resolveCallbackOrigin(request: NextRequest): string {
  const configuredStoreUrl = getStoreUrl();
  const allowedHosts = new Set<string>();
  try {
    const storeHost = new URL(configuredStoreUrl).host.toLowerCase();
    allowedHosts.add(storeHost);
    allowedHosts.add(storeHost.replace(/^www\./, ""));
    allowedHosts.add(`www.${storeHost.replace(/^www\./, "")}`);
  } catch {
    // Ignore malformed fallback URL
  }
  if (process.env.VERCEL_URL) {
    allowedHosts.add(process.env.VERCEL_URL.toLowerCase());
  }

  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const forwardedProto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase() === "http"
      ? "http"
      : "https";

  if (
    forwardedHost &&
    /^[a-z0-9.-]+(:\d+)?$/i.test(forwardedHost) &&
    allowedHosts.has(forwardedHost)
  ) {
    return `${forwardedProto}://${forwardedHost}`;
  }

  const reqOrigin = request.nextUrl.origin;
  if (
    process.env.VERCEL === "1" &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqOrigin)
  ) {
    return configuredStoreUrl;
  }
  return reqOrigin;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = resolveCallbackOrigin(request);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const rawType = searchParams.get("type");
  const safeNext = sanitizeRedirectPath(searchParams.get("next"), "/account");

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${origin}/login`);
  }

  const supabase = await getRequestSupabaseClient();
  if (!supabase) {
    return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${safeNext}`);
    }
  } else if (tokenHash && rawType && VALID_EMAIL_OTP_TYPES.has(rawType as EmailOtpType)) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: rawType as EmailOtpType,
    });
    if (!error) {
      return NextResponse.redirect(`${origin}${safeNext}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
