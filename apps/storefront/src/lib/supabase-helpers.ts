import { cookies } from "next/headers";
import {
  createSupabasePublicServerClient,
  createSupabaseServerClient,
  isSupabaseConfigured,
  type TypedSupabaseClient,
} from "@spread/shared";

export async function getRequestSupabaseClient(): Promise<TypedSupabaseClient | null> {
  if (!isSupabaseConfigured()) return null;
  const cookieStore = await cookies();
  // `@supabase/ssr` 0.6.x declares a 3-param SupabaseClient generic while
  // `@supabase/supabase-js` 2.x expects 4 params; normalize to TypedSupabaseClient.
  return createSupabaseServerClient(cookieStore) as unknown as TypedSupabaseClient;
}

export function getPublicSupabaseClient(): TypedSupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  return createSupabasePublicServerClient();
}

export async function getCurrentUser() {
  const supabase = await getRequestSupabaseClient();
  if (!supabase) return null;
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user ?? null;
  } catch {
    return null;
  }
}

export function getSafeErrorMessage(error: unknown, fallback = "Something went wrong."): string {
  if (!error) return fallback;
  if (typeof error === "string") return error;
  if (typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return fallback;
}
