import type { ProductImage, ProductVariant, VariantAttributes } from "../types";

export interface GalleryImageItem {
  url: string;
  alt: string;
  color: string | null;
}

const COLOR_ATTRIBUTE_KEYS = new Set(["color", "colour"]);

/**
 * Returns true if a variant attribute key represents a product colour
 * (matches "Color" / "Colour", case-insensitive).
 */
export function isColorAttributeKey(key: string): boolean {
  return COLOR_ATTRIBUTE_KEYS.has(key.trim().toLowerCase());
}

/**
 * Normalizes a colour label for case-insensitive comparison.
 */
export function normalizeColorKey(color: string | null | undefined): string | null {
  if (typeof color !== "string") return null;
  const trimmed = color.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Extracts the colour value from a variant's attribute map (if present).
 */
export function getVariantColorValue(
  attributes: VariantAttributes | null | undefined
): string | null {
  if (!attributes) return null;
  for (const [key, value] of Object.entries(attributes)) {
    if (isColorAttributeKey(key) && typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

/**
 * Collects distinct colour display labels from option groups and/or product variants,
 * preserving first-seen casing and order while deduplicating case-insensitively.
 */
export function extractDistinctColors(
  variants: Pick<ProductVariant, "attributes">[],
  optionGroups?: { name: string; values: string[] }[]
): string[] {
  const seen = new Set<string>();
  const colors: string[] = [];

  const pushColor = (raw: string | null | undefined) => {
    if (!raw) return;
    const trimmed = raw.trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) return;
    seen.add(key);
    colors.push(trimmed);
  };

  if (optionGroups) {
    for (const group of optionGroups) {
      if (!isColorAttributeKey(group.name)) continue;
      for (const value of group.values) {
        pushColor(value);
      }
    }
  }

  for (const variant of variants) {
    pushColor(getVariantColorValue(variant.attributes));
  }

  return colors;
}

function sortProductImages<
  T extends Pick<ProductImage, "is_primary" | "display_order">,
>(images: T[]): T[] {
  return [...images].sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return a.display_order - b.display_order;
  });
}

/**
 * Resolves the best single image URL for a given colour.
 * Prefers color-matched images (primary first, then display_order),
 * falling back to `fallbackUrl`, then the product's primary/first image.
 */
export function resolveImageForColor(
  images: Pick<ProductImage, "image_url" | "color" | "is_primary" | "display_order">[],
  color: string | null | undefined,
  fallbackUrl?: string | null
): string | null {
  const sorted = sortProductImages(images);
  const targetKey = normalizeColorKey(color);

  if (targetKey) {
    const matched = sorted.find(
      (img) => Boolean(img.image_url) && normalizeColorKey(img.color) === targetKey
    );
    if (matched) return matched.image_url;
  }

  return (
    fallbackUrl ||
    sorted.find((img) => img.is_primary && Boolean(img.image_url))?.image_url ||
    sorted.find((img) => Boolean(img.image_url))?.image_url ||
    null
  );
}

/**
 * Builds the ordered, deduplicated storefront gallery for a selected colour.
 *
 * - If the selected colour has at least one linked image, returns those colour images
 *   first (primary first, then display_order), followed by general unassigned images
 *   (`color == null`).
 * - If no colour is selected or the selected colour has no linked images, falls back
 *   to the full product gallery starting with `mainImageUrl`.
 */
export function getGalleryImagesForColor(
  images: Pick<
    ProductImage,
    "image_url" | "alt_text" | "color" | "is_primary" | "display_order"
  >[],
  color: string | null | undefined,
  mainImageUrl?: string | null,
  fallbackAlt = "Product"
): GalleryImageItem[] {
  const sorted = sortProductImages(images);
  const targetKey = normalizeColorKey(color);

  if (targetKey) {
    const colorMatches = sorted.filter(
      (img) => Boolean(img.image_url) && normalizeColorKey(img.color) === targetKey
    );
    if (colorMatches.length > 0) {
      const generalImages = sorted.filter(
        (img) => Boolean(img.image_url) && normalizeColorKey(img.color) === null
      );
      const result: GalleryImageItem[] = [];
      const seen = new Set<string>();
      for (const img of [...colorMatches, ...generalImages]) {
        if (seen.has(img.image_url)) continue;
        seen.add(img.image_url);
        result.push({
          url: img.image_url,
          alt: img.alt_text || fallbackAlt,
          color: img.color ?? null,
        });
      }
      return result;
    }
  }

  const result: GalleryImageItem[] = [];
  const seen = new Set<string>();

  if (mainImageUrl) {
    const matchingRow = sorted.find((img) => img.image_url === mainImageUrl);
    seen.add(mainImageUrl);
    result.push({
      url: mainImageUrl,
      alt: matchingRow?.alt_text || fallbackAlt,
      color: matchingRow?.color ?? null,
    });
  }

  for (const img of sorted) {
    if (!img.image_url || seen.has(img.image_url)) continue;
    seen.add(img.image_url);
    result.push({
      url: img.image_url,
      alt: img.alt_text || fallbackAlt,
      color: img.color ?? null,
    });
  }

  return result;
}

const EXACT_COLOR_HEX_MAP: Record<string, string> = {
  black: "#111318",
  "obsidian black": "#111318",
  "jet black": "#0B0D11",
  charcoal: "#374151",
  graphite: "#4B5563",
  slate: "#64748B",
  grey: "#9CA3AF",
  gray: "#9CA3AF",
  "light grey": "#D1D5DB",
  "light gray": "#D1D5DB",
  "dark grey": "#4B5563",
  "dark gray": "#4B5563",
  silver: "#CBD5E1",
  white: "#FFFFFF",
  "off white": "#F8F7F4",
  "off-white": "#F8F7F4",
  ivory: "#FFFFF0",
  cream: "#F5F0E1",
  ecru: "#EFEAD8",
  beige: "#D6C5A9",
  sand: "#D2B48C",
  camel: "#C19A6B",
  tan: "#C69C6D",
  khaki: "#B8A88A",
  taupe: "#8B7D70",
  brown: "#6F4E37",
  chocolate: "#4A2C1D",
  coffee: "#5C4033",
  espresso: "#3C2415",
  rust: "#B45309",
  terracotta: "#C85A32",
  copper: "#B87333",
  navy: "#1E3A5F",
  "navy blue": "#1E3A5F",
  "midnight blue": "#172554",
  indigo: "#312E81",
  denim: "#3B5998",
  "royal blue": "#2563EB",
  cobalt: "#1D4ED8",
  blue: "#2563EB",
  "sky blue": "#60A5FA",
  "baby blue": "#93C5FD",
  "powder blue": "#BFDBFE",
  "ice blue": "#DBEAFE",
  teal: "#0D9488",
  turquoise: "#14B8A6",
  cyan: "#06B6D4",
  aqua: "#22D3EE",
  green: "#16A34A",
  emerald: "#059669",
  "forest green": "#166534",
  "bottle green": "#0F4C3A",
  "dark green": "#14532D",
  olive: "#556B2F",
  "olive green": "#556B2F",
  sage: "#9CAF88",
  mint: "#6EE7B7",
  lime: "#84CC16",
  pistachio: "#93C572",
  yellow: "#EAB308",
  mustard: "#CA8A04",
  gold: "#D4AF37",
  amber: "#F59E0B",
  lemon: "#FDE047",
  orange: "#EA580C",
  coral: "#FB7185",
  peach: "#FDBA74",
  red: "#DC2626",
  crimson: "#B91C1C",
  scarlet: "#EF4444",
  maroon: "#7F1D1D",
  burgundy: "#722F37",
  wine: "#5E1928",
  pink: "#EC4899",
  "hot pink": "#DB2777",
  "baby pink": "#F9A8D4",
  blush: "#FBCFE8",
  rose: "#F43F5E",
  magenta: "#C026D3",
  purple: "#7C3AED",
  violet: "#6D28D9",
  lavender: "#C4B5FD",
  lilac: "#D8B4FE",
  plum: "#581C87",
  mauve: "#B784A7",
};

const BASE_COLOR_WORDS = [
  "black",
  "white",
  "navy",
  "blue",
  "red",
  "maroon",
  "burgundy",
  "wine",
  "green",
  "olive",
  "sage",
  "mint",
  "emerald",
  "teal",
  "yellow",
  "mustard",
  "gold",
  "orange",
  "peach",
  "coral",
  "pink",
  "rose",
  "blush",
  "purple",
  "lavender",
  "lilac",
  "violet",
  "plum",
  "brown",
  "tan",
  "camel",
  "beige",
  "cream",
  "ivory",
  "khaki",
  "sand",
  "grey",
  "gray",
  "charcoal",
  "silver",
  "denim",
  "indigo",
  "rust",
] as const;

/**
 * Best-effort CSS hex colour for a human-readable colour name (e.g. "Navy Blue" -> "#1E3A5F").
 * Returns `null` when unrecognized so UI components can render a clean neutral indicator.
 */
export function resolveColorSwatchHex(colorName: string | null | undefined): string | null {
  const normalized = normalizeColorKey(colorName);
  if (!normalized) return null;

  if (/^#[0-9a-f]{6}$/i.test(normalized) || /^#[0-9a-f]{3}$/i.test(normalized)) {
    return normalized;
  }

  const exact = EXACT_COLOR_HEX_MAP[normalized];
  if (exact) return exact;

  const words = normalized.split(/[\s/_-]+/).filter(Boolean);
  for (let i = words.length - 1; i >= 0; i -= 1) {
    const word = words[i]!;
    if ((BASE_COLOR_WORDS as readonly string[]).includes(word)) {
      return EXACT_COLOR_HEX_MAP[word] ?? null;
    }
  }

  return null;
}
