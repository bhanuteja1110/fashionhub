import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@spread/shared";
import { createOwnerMiddlewareClient } from "@/lib/supabase-server";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/products",
  "/categories",
  "/inventory",
  "/orders",
  "/customers",
  "/coupons",
  "/settings",
];

function isProtectedRoute(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow unconfigured setup screens and PKCE auth callbacks to proceed uninterrupted.
  if (!isSupabaseConfigured() || pathname === "/auth/callback") {
    return NextResponse.next();
  }

  const { supabase, getResponse } = createOwnerMiddlewareClient(
    request,
    (req) => NextResponse.next({ request: req })
  );

  // Refresh session cookies and verify the authenticated user on the server.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isProtected = isProtectedRoute(pathname);

  if (isProtected) {
    if (!user) {
      const loginUrl = new URL("/login", request.url);
      if (pathname !== "/dashboard") {
        loginUrl.searchParams.set("next", pathname);
      }
      return NextResponse.redirect(loginUrl);
    }

    // Strict server-side role verification directly from PostgreSQL `profiles`.
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    const authorized = profile?.role === "owner" || profile?.role === "staff";
    if (!authorized) {
      const deniedUrl = new URL("/unauthorized", request.url);
      return NextResponse.redirect(deniedUrl);
    }
  }

  // Redirect already-authorized owners/staff away from /login straight to /dashboard.
  if (pathname === "/login" && user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.role === "owner" || profile?.role === "staff") {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }

  return getResponse();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
