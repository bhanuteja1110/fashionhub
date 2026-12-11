export interface GuestCartEntry {
  variant_id: string;
  quantity: number;
}

const GUEST_CART_KEY = "spread_guest_cart_v1";
const RECENTLY_VIEWED_KEY = "spread_recently_viewed_v1";
const RECENT_SEARCHES_KEY = "spread_recent_searches_v1";

export function readGuestCart(): GuestCartEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is GuestCartEntry =>
          item &&
          typeof item.variant_id === "string" &&
          typeof item.quantity === "number" &&
          item.quantity > 0
      )
      .map((item) => ({
        variant_id: item.variant_id,
        quantity: Math.min(50, Math.max(1, Math.floor(item.quantity))),
      }));
  } catch {
    return [];
  }
}

export function writeGuestCart(entries: GuestCartEntry[]): void {
  if (typeof window === "undefined") return;
  try {
    const cleaned = entries.filter((e) => e.quantity > 0);
    if (cleaned.length === 0) {
      window.localStorage.removeItem(GUEST_CART_KEY);
    } else {
      window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(cleaned));
    }
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function clearGuestCart(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(GUEST_CART_KEY);
  } catch {
    // Ignore
  }
}

export function readRecentlyViewedSlugs(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENTLY_VIEWED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s): s is string => typeof s === "string" && s.length > 0).slice(0, 12);
  } catch {
    return [];
  }
}

export function pushRecentlyViewedSlug(slug: string): string[] {
  if (typeof window === "undefined" || !slug) return [];
  try {
    const existing = readRecentlyViewedSlugs().filter((s) => s !== slug);
    const updated = [slug, ...existing].slice(0, 12);
    window.localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}

export function readRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s): s is string => typeof s === "string" && s.trim().length > 0).slice(0, 6);
  } catch {
    return [];
  }
}

export function pushRecentSearch(term: string): string[] {
  if (typeof window === "undefined") return [];
  const trimmed = term.trim();
  if (!trimmed) return readRecentSearches();
  try {
    const existing = readRecentSearches().filter(
      (s) => s.toLowerCase() !== trimmed.toLowerCase()
    );
    const updated = [trimmed, ...existing].slice(0, 6);
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}

export function clearRecentSearches(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Ignore
  }
}
