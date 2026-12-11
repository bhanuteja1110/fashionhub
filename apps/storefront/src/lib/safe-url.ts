const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;

/**
 * Sanitize an internal or external CMS href.
 * Allows single-leading-slash relative paths (rejecting `//`, `/\`, backslashes, and control chars)
 * or explicit `http:` / `https:` URLs. Rejects `javascript:`, `data:`, `vbscript:`, etc.
 */
export function sanitizeHref(
  href: string | null | undefined,
  fallback = "/shop"
): string {
  if (!href || typeof href !== "string") return fallback;
  const trimmed = href.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) return fallback;

  if (trimmed.startsWith("/")) {
    // Reject protocol-relative (`//evil.com`), backslash (`/\evil.com`), or embedded backslashes
    if (/^\/(?![/\\])/.test(trimmed) && !trimmed.includes("\\")) {
      return trimmed;
    }
    return fallback;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // Invalid URL
  }

  return fallback;
}

/**
 * Strictly sanitize an external URL (e.g. social_links).
 * Allows only `https://` or `http://` URLs; returns `null` otherwise.
 */
export function sanitizeExternalUrl(
  href: string | null | undefined
): string | null {
  if (!href || typeof href !== "string") return null;
  const trimmed = href.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // Invalid URL
  }

  return null;
}

/**
 * Sanitize a relative `next` redirect path (e.g. post-login redirect).
 * Strictly enforces a single leading `/` with no protocol-relative `//`,
 * backslashes `\`, or control characters.
 */
export function sanitizeRelativeNextPath(
  raw: string | null | undefined,
  fallback = "/account"
): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) return fallback;
  if (!/^\/(?![/\\])/.test(trimmed) || trimmed.includes("\\")) {
    return fallback;
  }
  return trimmed;
}
