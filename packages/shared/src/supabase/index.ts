import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types/database";

export type TypedSupabaseClient = SupabaseClient<Database>;

export { createSupabaseBrowserClient } from "./browser";
export {
  createSupabaseServerClient,
  createSupabasePublicServerClient,
  type CookiePair,
  type ServerCookieStore,
} from "./server";
export { createSupabaseAdminClient } from "./admin";
export {
  createSupabaseMiddlewareClient,
  type MiddlewareRequestLike,
  type MiddlewareResponseLike,
} from "./middleware";
