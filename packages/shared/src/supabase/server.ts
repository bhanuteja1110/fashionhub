import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { assertSupabasePublicEnv } from "../env";
import type { Database } from "../types/database";

export interface CookiePair {
  name: string;
  value: string;
}

/**
 * Structural cookie store interface directly compatible with Next.js 15 `await cookies()`.
 */
export interface ServerCookieStore {
  getAll(): CookiePair[];
  set?(name: string, value: string, options?: CookieOptions): void;
}

/**
 * Create a typed Supabase server client bound to the incoming request's cookie store.
 * Pass `await cookies()` from `next/headers` in Server Components, Server Actions, or Route Handlers.
 */
export function createSupabaseServerClient(cookieStore: ServerCookieStore) {
  const { supabaseUrl, supabaseAnonKey } = assertSupabasePublicEnv();

  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        if (!cookieStore.set) return;
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a read-only Server Component; middleware handles session refresh.
        }
      },
    },
  });
}

let publicServerClient: ReturnType<typeof createClient<Database>> | undefined;

/**
 * Stateless public Supabase client using the anon key without request cookies.
 * Reuses a process-scoped singleton so concurrent public catalog requests avoid
 * repeated client allocations. Safe for static generation and public cached queries.
 */
export function createSupabasePublicServerClient() {
  if (!publicServerClient) {
    const { supabaseUrl, supabaseAnonKey } = assertSupabasePublicEnv();
    publicServerClient = createClient<Database>(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return publicServerClient;
}
