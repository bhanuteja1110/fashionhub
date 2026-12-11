const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Convert any string into a clean URL-safe lowercase hyphenated slug.
 */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Verify whether a string matches the strict Famous Fashion Hub URL slug format.
 */
export function isValidSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug);
}

/**
 * Generate a collision-free slug candidate against a set of existing slugs.
 */
export function generateUniqueSlugCandidate(
  input: string,
  existingSlugs: Iterable<string>
): string {
  const base = slugify(input) || "item";
  const taken = new Set<string>();
  for (const s of existingSlugs) {
    taken.add(s.toLowerCase());
  }

  if (!taken.has(base)) return base;

  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}
