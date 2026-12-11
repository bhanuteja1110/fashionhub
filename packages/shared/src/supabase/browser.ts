import { createBrowserClient } from "@supabase/ssr";
import { assertSupabasePublicEnv } from "../env";
import type { Database } from "../types/database";

let browserClient: ReturnType<typeof createBrowserClient<Database>> | undefined;

/**
 * Create (or reuse singleton) typed Supabase browser client for Client Components.
 */
export function createSupabaseBrowserClient() {
  if (!browserClient) {
    const { supabaseUrl, supabaseAnonKey } = assertSupabasePublicEnv();
    browserClient = createBrowserClient<Database>(supabaseUrl, supabaseAnonKey);
  }
  return browserClient;
}
