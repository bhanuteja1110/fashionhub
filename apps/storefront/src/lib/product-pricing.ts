import { getEffectiveVariantPrice } from "@spread/shared/domain";
import type { StorefrontProduct } from "./types";

export interface ProductDisplayPricing {
  sellingPrice: number;
  originalPrice: number | null;
  discountPercent: number;
  hasPriceRange: boolean;
}

/**
 * Resolve the storefront display price for a product, respecting variant price overrides.
 * Picks the lowest effective price among available variants (or all variants if none available).
 */
export function getProductDisplayPrice(
  product: StorefrontProduct
): ProductDisplayPricing {
  const activeVariants = product.variants.filter((v) => v.is_available);
  const pool = activeVariants.length > 0 ? activeVariants : product.variants;

  if (pool.length === 0) {
    return {
      ...getEffectiveVariantPrice(product),
      hasPriceRange: false,
    };
  }

  let lowest = getEffectiveVariantPrice(product, pool[0]);
  let highestPrice = lowest.sellingPrice;

  for (let i = 1; i < pool.length; i += 1) {
    const candidate = getEffectiveVariantPrice(product, pool[i]);
    if (candidate.sellingPrice > highestPrice) {
      highestPrice = candidate.sellingPrice;
    }
    if (candidate.sellingPrice < lowest.sellingPrice) {
      lowest = candidate;
    }
  }

  return {
    ...lowest,
    hasPriceRange: highestPrice > lowest.sellingPrice,
  };
}
