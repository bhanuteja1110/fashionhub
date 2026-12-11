import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseMiddlewareClient, isSupabaseConfigured } from "@spread/shared";

const PROTECTED_PREFIXES = ["/account", "/checkout", "/order-confirmation"];
const AUTH_ROUTES = new Set([
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
]);

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (!isSupabaseConfigured()) {
    return NextResponse.next({ request });
  }

  // On public auth pages, skip Supabase auth round-trip entirely when no session cookie exists
  if (AUTH_ROUTES.has(pathname)) {
    const hasAuthCookie = request.cookies
      .getAll()
      .some((cookie) => cookie.name.startsWith("sb-"));

    if (!hasAuthCookie) {
      return NextResponse.next({ request });
    }
  }

  const { supabase, getResponse } = createSupabaseMiddlewareClient(request, (req) =>
    NextResponse.next({ request: req })
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && isProtectedPath(pathname)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return getResponse();
}

export const config = {
  matcher: [
    "/account/:path*",
    "/checkout/:path*",
    "/order-confirmation/:path*",
    "/login",
    "/register",
    "/forgot-password",
    "/reset-password",
  ],
};
