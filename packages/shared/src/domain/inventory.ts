import type {
  ProductStatus,
  ProductVariant,
  PublicProduct,
  StockStatus,
  VariantAttributes,
} from "../types";

/**
 * Strip blank attribute pairs and trim keys/values.
 */
export function normalizeVariantAttributes(
  attributes: VariantAttributes | null | undefined
): VariantAttributes {
  if (!attributes) return {};
  const cleaned: VariantAttributes = {};
  const keys = Object.keys(attributes).sort((a, b) =>
    a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0
  );
  for (const key of keys) {
    const trimmedKey = key.trim();
    const rawVal = attributes[key];
    const trimmedVal = typeof rawVal === "string" ? rawVal.trim() : "";
    if (trimmedKey && trimmedVal) {
      cleaned[trimmedKey] = trimmedVal;
    }
  }
  return cleaned;
}

/**
 * Generate a canonical, deterministic attributes fingerprint for unique variant constraints.
 * Format: sorted lowercase "key=value|key2=value2", or "default" when empty.
 */
export function createAttributesFingerprint(
  attributes: VariantAttributes | null | undefined
): string {
  const normalized = normalizeVariantAttributes(attributes);
  const pairs = Object.entries(normalized)
    .map(([k, v]) => [k.toLowerCase(), v.toLowerCase()] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`);

  return pairs.length > 0 ? pairs.join("|") : "default";
}

/**
 * Build a clean human-readable variant title from its attribute values (e.g., "Obsidian Black / M").
 */
export function formatVariantTitle(
  attributes: VariantAttributes | null | undefined,
  fallback = "Default"
): string {
  const normalized = normalizeVariantAttributes(attributes);
  const values = Object.values(normalized);
  return values.length > 0 ? values.join(" / ") : fallback;
}

/**
 * Deterministically derive a clean uppercase variant SKU from base SKU and attributes.
 */
export function generateVariantSku(
  baseSku: string,
  attributes: VariantAttributes | null | undefined
): string {
  const cleanBase = baseSku
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  const normalized = normalizeVariantAttributes(attributes);
  const tokens = Object.entries(normalized)
    .sort(([a], [b]) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1))
    .map(([, val]) =>
      val
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "")
        .slice(0, 6)
    )
    .filter(Boolean);

  if (tokens.length === 0) {
    return `${cleanBase || "SKU"}-DEF`;
  }

  return `${cleanBase || "SKU"}-${tokens.join("-")}`;
}

/**
 * Detect duplicate SKUs or duplicate canonical attribute combinations within a variant list.
 */
export function findDuplicateVariants(
  variants: { sku: string; attributes: VariantAttributes }[]
): {
  duplicateSkus: string[];
  duplicateFingerprints: string[];
} {
  const seenSkus = new Set<string>();
  const duplicateSkus = new Set<string>();
  const seenFingerprints = new Set<string>();
  const duplicateFingerprints = new Set<string>();

  for (const variant of variants) {
    const normalizedSku = variant.sku.trim().toUpperCase();
    if (normalizedSku) {
      if (seenSkus.has(normalizedSku)) {
        duplicateSkus.add(normalizedSku);
      } else {
        seenSkus.add(normalizedSku);
      }
    }

    const fingerprint = createAttributesFingerprint(variant.attributes);
    if (seenFingerprints.has(fingerprint)) {
      duplicateFingerprints.add(fingerprint);
    } else {
      seenFingerprints.add(fingerprint);
    }
  }

  return {
    duplicateSkus: Array.from(duplicateSkus),
    duplicateFingerprints: Array.from(duplicateFingerprints),
  };
}

/**
 * Compute inventory status for a single variant.
 */
export function getVariantStockStatus(params: {
  stockQuantity: number;
  lowStockThreshold?: number;
  trackInventory?: boolean;
  continueSellingOutOfStock?: boolean;
  isAvailable?: boolean;
}): StockStatus {
  const {
    stockQuantity,
    lowStockThreshold = 5,
    trackInventory = true,
    continueSellingOutOfStock = false,
    isAvailable = true,
  } = params;

  if (!isAvailable) return "out_of_stock";
  if (!trackInventory) return "in_stock";
  if (stockQuantity <= 0) {
    return continueSellingOutOfStock ? "in_stock" : "out_of_stock";
  }
  if (stockQuantity <= lowStockThreshold) return "low_stock";
  return "in_stock";
}

/**
 * Check whether a variant can be purchased for the requested quantity.
 */
export function isVariantPurchasable(params: {
  stockQuantity: number;
  requestedQuantity?: number;
  trackInventory?: boolean;
  continueSellingOutOfStock?: boolean;
  isAvailable?: boolean;
  productStatus?: ProductStatus;
}): {
  purchasable: boolean;
  maxQuantity: number;
  reason?: string;
} {
  const {
    stockQuantity,
    requestedQuantity = 1,
    trackInventory = true,
    continueSellingOutOfStock = false,
    isAvailable = true,
    productStatus = "published",
  } = params;

  if (productStatus !== "published") {
    return {
      purchasable: false,
      maxQuantity: 0,
      reason: "This product is not currently available.",
    };
  }

  if (!isAvailable) {
    return {
      purchasable: false,
      maxQuantity: 0,
      reason: "This variant is currently unavailable.",
    };
  }

  if (!trackInventory || continueSellingOutOfStock) {
    return { purchasable: requestedQuantity > 0, maxQuantity: 50 };
  }

  if (stockQuantity <= 0) {
    return {
      purchasable: false,
      maxQuantity: 0,
      reason: "Out of stock.",
    };
  }

  if (requestedQuantity > stockQuantity) {
    return {
      purchasable: false,
      maxQuantity: stockQuantity,
      reason: `Only ${stockQuantity} item(s) remaining in stock.`,
    };
  }

  return { purchasable: requestedQuantity > 0, maxQuantity: stockQuantity };
}

/**
 * Sum total available stock across a product's active variants.
 */
export function getProductTotalStock(
  variants: Pick<ProductVariant, "stock_quantity" | "is_available">[]
): number {
  return variants.reduce(
    (sum, variant) => sum + (variant.is_available ? Math.max(0, variant.stock_quantity) : 0),
    0
  );
}

/**
 * Determine aggregate product stock status across its variants.
 */
export function getProductStockStatus(
  product: Pick<
    PublicProduct,
    "track_inventory" | "continue_selling_out_of_stock" | "low_stock_threshold"
  >,
  variants: Pick<ProductVariant, "stock_quantity" | "is_available">[]
): StockStatus {
  const activeVariants = variants.filter((v) => v.is_available);
  if (activeVariants.length === 0) return "out_of_stock";
  if (!product.track_inventory) return "in_stock";

  const totalStock = getProductTotalStock(activeVariants);
  if (totalStock <= 0) {
    return product.continue_selling_out_of_stock ? "in_stock" : "out_of_stock";
  }

  const hasHealthyVariant = activeVariants.some(
    (v) => v.stock_quantity > product.low_stock_threshold
  );
  return hasHealthyVariant ? "in_stock" : "low_stock";
}

/**
 * Validate an owner manual inventory adjustment before calling adjust_inventory_transactional().
 */
export function validateInventoryAdjustment(
  currentStock: number,
  adjustment: number,
  reason: string
): { valid: true; newStock: number } | { valid: false; error: string } {
  if (!Number.isInteger(adjustment) || adjustment === 0) {
    return { valid: false, error: "Adjustment quantity must be a non-zero whole number." };
  }
  if (!reason || reason.trim().length < 3) {
    return { valid: false, error: "A clear adjustment reason is required." };
  }
  const newStock = currentStock + adjustment;
  if (newStock < 0) {
    return {
      valid: false,
      error: `Stock cannot become negative (current: ${currentStock}, adjustment: ${adjustment}).`,
    };
  }
  return { valid: true, newStock };
}
