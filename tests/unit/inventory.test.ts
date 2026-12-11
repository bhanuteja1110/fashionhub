import { describe, expect, it } from "vitest";
import {
  createAttributesFingerprint,
  findDuplicateVariants,
  formatVariantTitle,
  generateUniqueSlugCandidate,
  generateVariantSku,
  getProductStockStatus,
  getProductTotalStock,
  getVariantStockStatus,
  isValidSlug,
  isVariantPurchasable,
  normalizeVariantAttributes,
  slugify,
  validateInventoryAdjustment,
} from "@spread/shared/domain";

describe("Stock status classification", () => {
  it("classifies in_stock, low_stock, and out_of_stock across threshold boundaries", () => {
    expect(getVariantStockStatus({ stockQuantity: 10, lowStockThreshold: 5 })).toBe("in_stock");
    expect(getVariantStockStatus({ stockQuantity: 6, lowStockThreshold: 5 })).toBe("in_stock");
    expect(getVariantStockStatus({ stockQuantity: 5, lowStockThreshold: 5 })).toBe("low_stock");
    expect(getVariantStockStatus({ stockQuantity: 1, lowStockThreshold: 5 })).toBe("low_stock");
    expect(getVariantStockStatus({ stockQuantity: 0, lowStockThreshold: 5 })).toBe("out_of_stock");
    expect(getVariantStockStatus({ stockQuantity: -2, lowStockThreshold: 5 })).toBe("out_of_stock");
  });

  it("respects isAvailable, trackInventory, and continueSellingOutOfStock rules", () => {
    // Unavailable variant is ALWAYS out_of_stock
    expect(
      getVariantStockStatus({
        stockQuantity: 100,
        trackInventory: false,
        continueSellingOutOfStock: true,
        isAvailable: false,
      })
    ).toBe("out_of_stock");

    // Untracked inventory is always in_stock when available
    expect(
      getVariantStockStatus({
        stockQuantity: 0,
        trackInventory: false,
        continueSellingOutOfStock: false,
        isAvailable: true,
      })
    ).toBe("in_stock");

    // Backorder / continue_selling_out_of_stock keeps zero-stock variants purchasable as in_stock
    expect(
      getVariantStockStatus({
        stockQuantity: 0,
        trackInventory: true,
        continueSellingOutOfStock: true,
        isAvailable: true,
      })
    ).toBe("in_stock");
  });

  it("computes aggregate product total stock and aggregate product stock status", () => {
    const variants = [
      { stock_quantity: 4, is_available: true },
      { stock_quantity: 2, is_available: true },
      { stock_quantity: 50, is_available: false }, // disabled variant excluded
    ];
    expect(getProductTotalStock(variants)).toBe(6);

    const trackedProduct = {
      track_inventory: true,
      continue_selling_out_of_stock: false,
      low_stock_threshold: 5,
    };
    // Both available variants are <= threshold (4 and 2) -> low_stock
    expect(getProductStockStatus(trackedProduct, variants)).toBe("low_stock");

    // Adding one healthy variant makes product in_stock
    expect(
      getProductStockStatus(trackedProduct, [...variants, { stock_quantity: 12, is_available: true }])
    ).toBe("in_stock");

    // All available variants at 0 -> out_of_stock unless continue_selling_out_of_stock is true
    const zeroVariants = [{ stock_quantity: 0, is_available: true }];
    expect(getProductStockStatus(trackedProduct, zeroVariants)).toBe("out_of_stock");
    expect(
      getProductStockStatus(
        { ...trackedProduct, continue_selling_out_of_stock: true },
        zeroVariants
      )
    ).toBe("in_stock");

    // No active variants at all -> out_of_stock even if untracked
    expect(
      getProductStockStatus(
        { track_inventory: false, continue_selling_out_of_stock: true, low_stock_threshold: 5 },
        [{ stock_quantity: 10, is_available: false }]
      )
    ).toBe("out_of_stock");
  });
});

describe("isVariantPurchasable rules", () => {
  it("blocks draft and archived products regardless of stock", () => {
    expect(
      isVariantPurchasable({ stockQuantity: 20, requestedQuantity: 1, productStatus: "draft" })
    ).toMatchObject({ purchasable: false, maxQuantity: 0 });

    expect(
      isVariantPurchasable({ stockQuantity: 20, requestedQuantity: 1, productStatus: "archived" })
    ).toMatchObject({ purchasable: false, maxQuantity: 0 });
  });

  it("blocks unavailable variants regardless of stock or trackInventory", () => {
    expect(
      isVariantPurchasable({
        stockQuantity: 20,
        requestedQuantity: 1,
        trackInventory: false,
        isAvailable: false,
      })
    ).toMatchObject({ purchasable: false, maxQuantity: 0 });
  });

  it("enforces stock bounds on tracked inventory without backorders", () => {
    expect(
      isVariantPurchasable({ stockQuantity: 0, requestedQuantity: 1 })
    ).toMatchObject({ purchasable: false, maxQuantity: 0 });

    expect(
      isVariantPurchasable({ stockQuantity: 3, requestedQuantity: 4 })
    ).toMatchObject({ purchasable: false, maxQuantity: 3 });

    expect(
      isVariantPurchasable({ stockQuantity: 3, requestedQuantity: 3 })
    ).toEqual({ purchasable: true, maxQuantity: 3 });

    expect(
      isVariantPurchasable({ stockQuantity: 3, requestedQuantity: 0 })
    ).toEqual({ purchasable: false, maxQuantity: 3 });
  });

  it("permits purchasing when trackInventory is false or continueSellingOutOfStock is true", () => {
    expect(
      isVariantPurchasable({
        stockQuantity: 0,
        requestedQuantity: 2,
        trackInventory: false,
      })
    ).toEqual({ purchasable: true, maxQuantity: 50 });

    expect(
      isVariantPurchasable({
        stockQuantity: 0,
        requestedQuantity: 5,
        trackInventory: true,
        continueSellingOutOfStock: true,
      })
    ).toEqual({ purchasable: true, maxQuantity: 50 });
  });
});

describe("Variant attribute normalization, canonical fingerprints, and SKU generation", () => {
  it("normalizes attributes by trimming keys/values, sorting keys, and stripping blanks", () => {
    const trimmed = normalizeVariantAttributes({
      " Size ": " M ",
      Color: "  Obsidian Black  ",
      EmptyVal: "   ",
      "   ": "Ignored",
    });

    expect(trimmed).toEqual({
      Color: "Obsidian Black",
      Size: "M",
    });

    const sorted = normalizeVariantAttributes({
      Size: "M",
      Color: "Obsidian Black",
    });
    expect(Object.keys(sorted)).toEqual(["Color", "Size"]);
    expect(normalizeVariantAttributes(null)).toEqual({});
    expect(normalizeVariantAttributes(undefined)).toEqual({});
  });

  it("produces identical canonical fingerprints regardless of key order, casing, or whitespace", () => {
    const fp1 = createAttributesFingerprint({ size: "M", color: "Black" });
    const fp2 = createAttributesFingerprint({ color: "Black", size: "M" });
    const fp3 = createAttributesFingerprint({ " COLOR ": " black ", Size: " m " });

    expect(fp1).toBe("color=black|size=m");
    expect(fp1).toBe(fp2);
    expect(fp1).toBe(fp3);

    expect(createAttributesFingerprint({})).toBe("default");
    expect(createAttributesFingerprint(null)).toBe("default");
  });

  it("formats readable variant titles and generates clean deterministic SKUs", () => {
    expect(formatVariantTitle({ Size: "L", Color: "Obsidian Black" })).toBe("Obsidian Black / L");
    expect(formatVariantTitle({}, "Standard")).toBe("Standard");

    expect(generateVariantSku("ffh-tee 01", { Size: "XL", Color: "Obsidian Black" })).toBe(
      "FFH-TEE-01-OBSIDI-XL"
    );
    expect(generateVariantSku("FFH-WALLET", {})).toBe("FFH-WALLET-DEF");
  });

  it("detects duplicate variant attribute fingerprints and duplicate SKUs case-insensitively", () => {
    const result = findDuplicateVariants([
      { sku: "FFH-TEE-BLK-M", attributes: { size: "M", color: "Black" } },
      { sku: "ffh-tee-blk-m ", attributes: { Color: "black", Size: "m" } },
      { sku: "FFH-TEE-WHT-L", attributes: { color: "White", size: "L" } },
      { sku: "FFH-TEE-WHT-L2", attributes: { size: "l", color: " white " } },
    ]);

    expect(result.duplicateSkus).toEqual(["FFH-TEE-BLK-M"]);
    expect(result.duplicateFingerprints).toEqual(["color=black|size=m", "color=white|size=l"]);

    const clean = findDuplicateVariants([
      { sku: "FFH-1", attributes: { color: "Black", size: "S" } },
      { sku: "FFH-2", attributes: { color: "Black", size: "M" } },
    ]);
    expect(clean).toEqual({ duplicateSkus: [], duplicateFingerprints: [] });
  });
});

describe("Manual inventory adjustment validation", () => {
  it("accepts positive restocks and safe reductions down to zero", () => {
    expect(validateInventoryAdjustment(10, 5, "New stock received")).toEqual({
      valid: true,
      newStock: 15,
    });
    expect(validateInventoryAdjustment(5, -5, "Damaged batch written off")).toEqual({
      valid: true,
      newStock: 0,
    });
  });

  it("blocks adjustments that would cause negative stock", () => {
    const result = validateInventoryAdjustment(3, -4, "Damaged units");
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.error).toContain("negative");
    }
  });

  it("blocks zero or non-integer adjustments and missing/too-short reasons", () => {
    expect(validateInventoryAdjustment(10, 0, "Cycle count").valid).toBe(false);
    expect(validateInventoryAdjustment(10, 1.5, "Cycle count").valid).toBe(false);
    expect(validateInventoryAdjustment(10, NaN, "Cycle count").valid).toBe(false);
    expect(validateInventoryAdjustment(10, 5, "").valid).toBe(false);
    expect(validateInventoryAdjustment(10, 5, "   ").valid).toBe(false);
    expect(validateInventoryAdjustment(10, 5, "ok").valid).toBe(false);
  });
});

describe("Slug utilities", () => {
  it("normalizes unicode/punctuation strings and resolves unique slug collisions", () => {
    expect(slugify("Home & Living — Café Set!")).toBe("home-living-cafe-set");
    expect(isValidSlug("home-living-cafe-set")).toBe(true);
    expect(isValidSlug("Invalid Slug")).toBe(false);
    expect(isValidSlug("-leading-hyphen")).toBe(false);
    expect(
      generateUniqueSlugCandidate("Classic Tee", ["classic-tee", "classic-tee-2"])
    ).toBe("classic-tee-3");
  });
});
