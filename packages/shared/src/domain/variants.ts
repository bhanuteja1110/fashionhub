import type { ProductVariant } from "../types";

export function extractAttributeKeys(variants: ProductVariant[]): string[] {
  const keySet = new Set<string>();
  for (const variant of variants) {
    for (const key of Object.keys(variant.attributes ?? {})) {
      if (key.trim()) keySet.add(key);
    }
  }
  return Array.from(keySet);
}

export function getValuesForAttribute(
  variants: ProductVariant[],
  key: string
): string[] {
  const values = new Set<string>();
  for (const variant of variants) {
    const val = variant.attributes?.[key];
    if (val) values.add(val);
  }
  return Array.from(values);
}
