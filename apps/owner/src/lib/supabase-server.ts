import {
  createSupabaseMiddlewareClient,
  createSupabaseServerClient,
  type MiddlewareRequestLike,
  type MiddlewareResponseLike,
  type ServerCookieStore,
  type TypedSupabaseClient,
} from "@spread/shared";

/**
 * Normalizes the `@supabase/ssr` v0.6 return type to `@spread/shared`'s `TypedSupabaseClient`
 * (`SupabaseClient<Database>` from `@supabase/supabase-js` v2.120+), ensuring full PostgREST
 * table and RPC type inference across all Server Components, Route Handlers, and middleware.
 */
export function createOwnerServerClient(cookieStore: ServerCookieStore): TypedSupabaseClient {
  return createSupabaseServerClient(cookieStore) as unknown as TypedSupabaseClient;
}

export function createOwnerMiddlewareClient<
  TRequest extends MiddlewareRequestLike,
  TResponse extends MiddlewareResponseLike,
>(
  request: TRequest,
  createResponse: (request: TRequest) => TResponse
): {
  supabase: TypedSupabaseClient;
  getResponse: () => TResponse;
} {
  const result = createSupabaseMiddlewareClient(request, createResponse);
  return {
    supabase: result.supabase as unknown as TypedSupabaseClient,
    getResponse: result.getResponse,
  };
}
