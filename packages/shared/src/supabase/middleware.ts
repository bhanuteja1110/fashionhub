import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { assertSupabasePublicEnv } from "../env";
import type { Database } from "../types/database";

export interface MiddlewareRequestLike {
  cookies: {
    getAll(): { name: string; value: string }[];
    set(name: string, value: string): unknown;
  };
}

export interface MiddlewareResponseLike {
  cookies: {
    set(name: string, value: string, options?: CookieOptions): unknown;
  };
}

/**
 * Framework-agnostic `@supabase/ssr` middleware helper compatible with Next.js 15
 * `NextRequest` and `NextResponse.next({ request })` without importing `next/server`.
 */
export function createSupabaseMiddlewareClient<
  TRequest extends MiddlewareRequestLike,
  TResponse extends MiddlewareResponseLike,
>(request: TRequest, createResponse: (request: TRequest) => TResponse) {
  const { supabaseUrl, supabaseAnonKey } = assertSupabasePublicEnv();
  let response = createResponse(request);

  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = createResponse(request);
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  return {
    supabase,
    getResponse: () => response,
  };
}
