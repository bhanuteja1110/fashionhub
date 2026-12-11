/**
 * Lightweight, zero-dependency sliding-window in-memory rate limiter.
 * Safe across Node.js, Next.js Route Handlers, and Edge runtimes.
 *
 * Uses bounded bucket storage with automatic expiration pruning so memory usage
 * stays strictly capped under high traffic or abusive burst patterns.
 */

export interface RateLimitOptions {
  /** Sliding window length in milliseconds. */
  windowMs: number;
  /** Maximum number of allowed requests per key within `windowMs`. */
  maxRequests: number;
  /** Optional clock provider for deterministic unit testing. */
  now?: () => number;
  /** Maximum distinct keys retained in memory before pruning oldest entries. */
  maxBuckets?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Epoch timestamp (ms) when the oldest request in the current window expires. */
  resetAt: number;
  /** Whole seconds until the caller should retry (0 when allowed). */
  retryAfterSeconds: number;
}

export interface RateLimiter {
  check(key: string): RateLimitResult;
  reset(key?: string): void;
  size(): number;
}

const DEFAULT_MAX_BUCKETS = 10_000;

export function createRateLimiter(options: RateLimitOptions): RateLimiter {
  const windowMs = Math.max(1_000, Math.floor(options.windowMs));
  const maxRequests = Math.max(1, Math.floor(options.maxRequests));
  const maxBuckets = Math.max(100, Math.floor(options.maxBuckets ?? DEFAULT_MAX_BUCKETS));
  const getNow = options.now ?? (() => Date.now());

  // Map preserves insertion order; we refresh keys on access for LRU-style eviction.
  const buckets = new Map<string, number[]>();

  function pruneStaleBuckets(now: number): void {
    const cutoff = now - windowMs;
    for (const [k, timestamps] of buckets) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        buckets.delete(k);
      } else {
        buckets.set(k, active);
      }
      if (buckets.size <= maxBuckets) {
        break;
      }
    }

    // If still above cap (active flood), evict oldest buckets
    while (buckets.size > maxBuckets) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
  }

  function check(rawKey: string): RateLimitResult {
    const key = rawKey.trim() || "anonymous";
    const now = getNow();
    const cutoff = now - windowMs;

    const existing = buckets.get(key) ?? [];
    const active = existing.filter((ts) => ts > cutoff);

    // Refresh key recency in Map
    if (buckets.has(key)) {
      buckets.delete(key);
    }

    if (active.length >= maxRequests) {
      buckets.set(key, active);
      const oldestTs = active[0] ?? now;
      const resetAt = oldestTs + windowMs;
      const retryAfterMs = Math.max(0, resetAt - now);
      return {
        allowed: false,
        limit: maxRequests,
        remaining: 0,
        resetAt,
        retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      };
    }

    active.push(now);
    buckets.set(key, active);

    if (buckets.size > maxBuckets) {
      pruneStaleBuckets(now);
    }

    const oldestTs = active[0] ?? now;
    return {
      allowed: true,
      limit: maxRequests,
      remaining: Math.max(0, maxRequests - active.length),
      resetAt: oldestTs + windowMs,
      retryAfterSeconds: 0,
    };
  }

  function reset(key?: string): void {
    if (key === undefined) {
      buckets.clear();
    } else {
      buckets.delete(key);
    }
  }

  function size(): number {
    return buckets.size;
  }

  return { check, reset, size };
}

/**
 * Extracts a best-effort client IP from standard proxy headers.
 */
export function getClientIp(request: {
  headers: { get(name: string): string | null };
}): string {
  const xForwardedFor = request.headers.get("x-forwarded-for");
  if (xForwardedFor) {
    const first = xForwardedFor.split(",")[0]?.trim();
    if (first) return first;
  }

  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  return "unknown";
}

/**
 * Builds standard rate-limit response headers (including `Retry-After` when throttled).
 */
export function buildRateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.resetAt / 1000)),
  };

  if (!result.allowed) {
    headers["Retry-After"] = String(result.retryAfterSeconds);
  }

  return headers;
}
