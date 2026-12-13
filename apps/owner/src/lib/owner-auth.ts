import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import {
  formatPhoneForDisplay,
  isSupabaseConfigured,
  type Profile,
  type TypedSupabaseClient,
  type UserRole,
} from "@spread/shared";
import { createOwnerServerClient } from "./supabase-server";

export interface OwnerSession {
  user: {
    id: string;
    email: string;
    phone: string;
  };
  profile: Profile;
  role: UserRole;
  isOwner: boolean;
  isOwnerOrStaff: boolean;
}

export interface AuthLookupResult {
  configured: boolean;
  authenticated: boolean;
  user: { id: string; email: string; phone: string } | null;
  profile: Profile | null;
  isOwner: boolean;
  isOwnerOrStaff: boolean;
  supabase: TypedSupabaseClient | null;
}

/**
 * Strictly reads the authenticated Supabase user from server cookies AND
 * verifies `profiles.role` directly from PostgreSQL (never trusting client state or JWT metadata).
 * Memoized per-request via `React.cache()` so layout + page guards share one lookup.
 */
export const getAuthContext = cache(async (): Promise<AuthLookupResult> => {
  if (!isSupabaseConfigured()) {
    return {
      configured: false,
      authenticated: false,
      user: null,
      profile: null,
      isOwner: false,
      isOwnerOrStaff: false,
      supabase: null,
    };
  }

  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      configured: true,
      authenticated: false,
      user: null,
      profile: null,
      isOwner: false,
      isOwnerOrStaff: false,
      supabase,
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) {
    return {
      configured: true,
      authenticated: true,
      user: {
        id: user.id,
        email: user.email ?? "",
        phone: formatPhoneForDisplay(user.phone ?? ""),
      },
      profile: null,
      isOwner: false,
      isOwnerOrStaff: false,
      supabase,
    };
  }

  const isOwner = profile.role === "owner";
  const isOwnerOrStaff = profile.role === "owner" || profile.role === "staff";

  return {
    configured: true,
    authenticated: true,
    user: {
      id: user.id,
      email: user.email ?? profile.email ?? "",
      phone: formatPhoneForDisplay(user.phone ?? profile.phone ?? ""),
    },
    profile,
    isOwner,
    isOwnerOrStaff,
    supabase,
  };
});

/**
 * Returns the verified owner/staff session, or null if unauthenticated or unauthorized.
 */
export async function getOwnerSession(): Promise<OwnerSession | null> {
  const ctx = await getAuthContext();
  if (!ctx.configured || !ctx.authenticated || !ctx.user || !ctx.profile || !ctx.isOwnerOrStaff) {
    return null;
  }

  return {
    user: ctx.user,
    profile: ctx.profile,
    role: ctx.profile.role,
    isOwner: ctx.isOwner,
    isOwnerOrStaff: ctx.isOwnerOrStaff,
  };
}

/**
 * Server Component guard requiring `profiles.role === 'owner'`.
 * Redirects unauthenticated users to `/login` and unauthorized users to `/unauthorized`.
 */
export async function requireOwner(redirectPath?: string): Promise<OwnerSession> {
  const ctx = await getAuthContext();

  if (!ctx.authenticated || !ctx.user) {
    const target = redirectPath ? `/login?next=${encodeURIComponent(redirectPath)}` : "/login";
    redirect(target);
  }

  if (!ctx.profile || !ctx.isOwner) {
    redirect("/unauthorized");
  }

  return {
    user: ctx.user,
    profile: ctx.profile,
    role: ctx.profile.role,
    isOwner: true,
    isOwnerOrStaff: true,
  };
}

/**
 * Server Component guard requiring `profiles.role IN ('owner', 'staff')`.
 * Redirects unauthenticated users to `/login` and customers to `/unauthorized`.
 */
export async function requireOwnerOrStaff(redirectPath?: string): Promise<OwnerSession> {
  const ctx = await getAuthContext();

  if (!ctx.authenticated || !ctx.user) {
    const target = redirectPath ? `/login?next=${encodeURIComponent(redirectPath)}` : "/login";
    redirect(target);
  }

  if (!ctx.profile || !ctx.isOwnerOrStaff) {
    redirect("/unauthorized");
  }

  return {
    user: ctx.user,
    profile: ctx.profile,
    role: ctx.profile.role,
    isOwner: ctx.isOwner,
    isOwnerOrStaff: true,
  };
}

export type ApiAuthResult =
  | {
      ok: true;
      supabase: TypedSupabaseClient;
      session: OwnerSession;
    }
  | {
      ok: false;
      response: NextResponse;
    };

/**
 * Strict server-side authorization guard for owner-only mutating API routes.
 */
export async function requireOwnerApi(): Promise<ApiAuthResult> {
  const ctx = await getAuthContext();

  if (!ctx.configured || !ctx.supabase) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Supabase environment is not configured." },
        { status: 503 }
      ),
    };
  }

  if (!ctx.authenticated || !ctx.user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required. Please sign in to the owner dashboard." },
        { status: 401 }
      ),
    };
  }

  if (!ctx.profile || !ctx.isOwner) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden. Store owner privileges are required for this action." },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true,
    supabase: ctx.supabase,
    session: {
      user: ctx.user,
      profile: ctx.profile,
      role: ctx.profile.role,
      isOwner: true,
      isOwnerOrStaff: true,
    },
  };
}

/**
 * Strict server-side authorization guard for owner/staff API routes (reads & order fulfillment).
 */
export async function requireOwnerOrStaffApi(): Promise<ApiAuthResult> {
  const ctx = await getAuthContext();

  if (!ctx.configured || !ctx.supabase) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Supabase environment is not configured." },
        { status: 503 }
      ),
    };
  }

  if (!ctx.authenticated || !ctx.user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required. Please sign in to the owner dashboard." },
        { status: 401 }
      ),
    };
  }

  if (!ctx.profile || !ctx.isOwnerOrStaff) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden. Owner or staff authorization is required." },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true,
    supabase: ctx.supabase,
    session: {
      user: ctx.user,
      profile: ctx.profile,
      role: ctx.profile.role,
      isOwner: ctx.isOwner,
      isOwnerOrStaff: true,
    },
  };
}
