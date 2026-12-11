import { createClient } from "@supabase/supabase-js";
import { assertSupabaseAdminEnv } from "../env";
import type { Database } from "../types/database";

/**
 * Create a privileged Supabase service-role client.
 * STRICTLY SERVER-ONLY: throws immediately if called in a browser environment.
 * Use ONLY in verified server routes, payment webhooks, and privileged administrative operations.
 */
export function createSupabaseAdminClient() {
  if (typeof window !== "undefined") {
    throw new Error(
      "SECURITY VIOLATION: createSupabaseAdminClient() cannot be invoked in browser code."
    );
  }

  const { supabaseUrl, supabaseServiceRoleKey } = assertSupabaseAdminEnv();

  return createClient<Database>(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
