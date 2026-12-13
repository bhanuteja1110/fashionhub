"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check, Minus, Plus, ShoppingBag } from "lucide-react";
import {
  formatCurrency,
  getEffectiveVariantPrice,
  getVariantColorValue,
  getVariantStockStatus,
  isColorAttributeKey,
  isVariantPurchasable,
  normalizeColorKey,
  resolveColorSwatchHex,
  resolveImageForColor,
} from "@spread/shared/domain";
import type { ProductVariant } from "@spread/shared/types";
import { Badge, Button, cn, Dialog } from "@spread/ui";
import type { StorefrontProduct } from "@/lib/types";
import { useCartWishlist } from "./cart-wishlist-provider";
import { StoreImage } from "./store-image";

export interface QuickViewModalProps {
  product: StorefrontProduct | null;
  open: boolean;
  onClose: () => void;
  initialColor?: string | null;
}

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

export function QuickViewModal({
  product,
  open,
  onClose,
  initialColor = null,
}: QuickViewModalProps) {
  const { addToCart, currency } = useCartWishlist();
  const [selectedAttrs, setSelectedAttrs] = React.useState<Record<string, string>>({});
  const [quantity, setQuantity] = React.useState(1);
  const [submitting, setSubmitting] = React.useState(false);

  const variants = React.useMemo(() => product?.variants ?? [], [product]);
  const attributeKeys = React.useMemo(() => extractAttributeKeys(variants), [variants]);

  React.useEffect(() => {
    if (!product || !open) return;
    const requestedKey = normalizeColorKey(initialColor);
    const matchingColorVariant = requestedKey
      ? variants.find(
          (v) =>
            normalizeColorKey(getVariantColorValue(v.attributes)) === requestedKey &&
            isVariantPurchasable({
              stockQuantity: v.stock_quantity,
              trackInventory: product.track_inventory,
              continueSellingOutOfStock: product.continue_selling_out_of_stock,
              isAvailable: v.is_available,
              productStatus: product.product_status,
            }).purchasable
        ) ??
        variants.find(
          (v) => normalizeColorKey(getVariantColorValue(v.attributes)) === requestedKey
        )
      : undefined;

    const defaultVariant =
      matchingColorVariant ??
      variants.find((v) =>
        isVariantPurchasable({
          stockQuantity: v.stock_quantity,
          trackInventory: product.track_inventory,
          continueSellingOutOfStock: product.continue_selling_out_of_stock,
          isAvailable: v.is_available,
          productStatus: product.product_status,
        }).purchasable
      ) ?? variants[0];

    setSelectedAttrs(defaultVariant?.attributes ?? {});
    setQuantity(1);
  }, [initialColor, open, product, variants]);

  const activeVariant = React.useMemo(() => {
    if (variants.length === 0) return null;
    if (attributeKeys.length === 0) return variants[0] ?? null;

    const exact = variants.find((v) =>
      attributeKeys.every((k) => (v.attributes?.[k] ?? "") === (selectedAttrs[k] ?? ""))
    );
    return exact ?? null;
  }, [attributeKeys, selectedAttrs, variants]);

  if (!product) return null;

  const { sellingPrice, originalPrice, discountPercent } = getEffectiveVariantPrice(
    product,
    activeVariant
  );

  const purchasability = activeVariant
    ? isVariantPurchasable({
        stockQuantity: activeVariant.stock_quantity,
        requestedQuantity: quantity,
        trackInventory: product.track_inventory,
        continueSellingOutOfStock: product.continue_selling_out_of_stock,
        isAvailable: activeVariant.is_available,
        productStatus: product.product_status,
      })
    : { purchasable: false, maxQuantity: 0, reason: "Select a valid variant." };

  const stockStatus = activeVariant
    ? getVariantStockStatus({
        stockQuantity: activeVariant.stock_quantity,
        lowStockThreshold: product.low_stock_threshold,
        trackInventory: product.track_inventory,
        continueSellingOutOfStock: product.continue_selling_out_of_stock,
        isAvailable: activeVariant.is_available,
      })
    : "out_of_stock";

  const isOptionAvailable = (key: string, value: string): boolean => {
    return variants.some((v) => {
      if (v.attributes?.[key] !== value) return false;
      const matchesOthers = attributeKeys
        .filter((k) => k !== key)
        .every((k) => !selectedAttrs[k] || v.attributes?.[k] === selectedAttrs[k]);
      if (!matchesOthers) return false;
      return isVariantPurchasable({
        stockQuantity: v.stock_quantity,
        trackInventory: product.track_inventory,
        continueSellingOutOfStock: product.continue_selling_out_of_stock,
        isAvailable: v.is_available,
        productStatus: product.product_status,
      }).purchasable;
    });
  };

  const handleSelectOption = (key: string, value: string) => {
    const next = { ...selectedAttrs, [key]: value };
    const exactMatch = variants.find((v) =>
      attributeKeys.every((k) => (v.attributes?.[k] ?? "") === (next[k] ?? ""))
    );
    if (exactMatch) {
      setSelectedAttrs(next);
    } else {
      const firstMatching = variants.find((v) => v.attributes?.[key] === value);
      setSelectedAttrs(firstMatching?.attributes ?? next);
    }
    setQuantity(1);
  };

  const handleAddToCart = async () => {
    if (!activeVariant || !purchasability.purchasable) return;
    setSubmitting(true);
    try {
      const ok = await addToCart(activeVariant.id, quantity);
      if (ok) {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const selectedColor = getVariantColorValue(selectedAttrs);
  const primaryImage = resolveImageForColor(
    product.images,
    selectedColor,
    product.main_image_url
  );

  return (
    <Dialog open={open} onClose={onClose} size="lg" title="Quick View">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-lg border border-border-subtle bg-bg-secondary">
          <StoreImage
            src={primaryImage}
            alt={product.name}
            fill
            objectPosition="top"
            sizes="(max-width: 768px) 100vw, 340px"
          />
          {discountPercent > 0 ? (
            <Badge variant="accent" size="sm" className="absolute left-3 top-3">
              {discountPercent}% off
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div>
              {product.brand ? (
                <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-ink-secondary">
                  {product.brand}
                </p>
              ) : null}
              <h3 className="mt-1 font-display text-xl font-semibold tracking-[-0.025em] text-ink-primary">
                {product.name}
              </h3>

              <div className="mt-2.5 flex items-baseline gap-2.5">
                <span className="spread-tabular text-lg font-semibold text-ink-primary">
                  {formatCurrency(sellingPrice, currency)}
                </span>
                {originalPrice ? (
                  <span className="spread-tabular text-sm text-ink-secondary line-through">
                    {formatCurrency(originalPrice, currency)}
                  </span>
                ) : null}
              </div>

              {product.short_description ? (
                <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
                  {product.short_description}
                </p>
              ) : null}
            </div>

            {attributeKeys.length > 0 ? (
              <div className="space-y-3.5 border-t border-border-subtle pt-4">
                {attributeKeys.map((key) => {
                  const values = getValuesForAttribute(variants, key);
                  return (
                    <div key={key} className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink-primary">{key}</span>
                        <span className="text-ink-secondary">{selectedAttrs[key] ?? "Select"}</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {values.map((val) => {
                          const isSelected = selectedAttrs[key] === val;
                          const available = isOptionAvailable(key, val);
                          const swatchHex = isColorAttributeKey(key)
                            ? resolveColorSwatchHex(val)
                            : null;
                          return (
                            <button
                              key={val}
                              type="button"
                              onClick={() => handleSelectOption(key, val)}
                              className={cn(
                                "inline-flex min-w-[40px] items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                                isSelected
                                  ? "border-accent bg-accent text-white shadow-subtle"
                                  : available
                                    ? "border-border-subtle bg-bg-primary text-ink-primary hover:border-accent/50 hover:text-accent"
                                    : "border-border-subtle bg-bg-secondary text-ink-secondary/60 line-through"
                              )}
                            >
                              {swatchHex ? (
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    "h-2.5 w-2.5 shrink-0 rounded-full border",
                                    isSelected ? "border-white/70" : "border-black/20"
                                  )}
                                  style={{ backgroundColor: swatchHex }}
                                />
                              ) : isSelected ? (
                                <Check className="h-3 w-3" aria-hidden="true" />
                              ) : null}
                              {val}
                              {isSelected && swatchHex ? (
                                <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}

            <div className="flex items-center justify-between border-t border-border-subtle pt-4">
              <div>
                {stockStatus === "in_stock" ? (
                  <Badge variant="success" size="sm" dot>
                    In stock
                  </Badge>
                ) : stockStatus === "low_stock" ? (
                  <Badge variant="warning" size="sm" dot>
                    Only {activeVariant?.stock_quantity} left
                  </Badge>
                ) : (
                  <Badge variant="error" size="sm" dot>
                    Out of stock
                  </Badge>
                )}
              </div>

              <div className="inline-flex items-center rounded-md border border-border-subtle bg-bg-primary">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="inline-flex h-8 w-8 items-center justify-center text-ink-primary transition-colors hover:bg-bg-secondary disabled:opacity-40"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="spread-tabular w-9 text-center text-sm font-medium">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={
                    !purchasability.purchasable || quantity >= Math.min(50, purchasability.maxQuantity)
                  }
                  onClick={() =>
                    setQuantity((q) => Math.min(Math.min(50, purchasability.maxQuantity), q + 1))
                  }
                  className="inline-flex h-8 w-8 items-center justify-center text-ink-primary transition-colors hover:bg-bg-secondary disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            <Button
              fullWidth
              size="lg"
              loading={submitting}
              disabled={!purchasability.purchasable}
              leftIcon={<ShoppingBag className="h-4 w-4" />}
              onClick={handleAddToCart}
            >
              {purchasability.purchasable ? "Add to Cart" : purchasability.reason ?? "Unavailable"}
            </Button>

            <Link
              href={
                selectedColor
                  ? `/product/${product.slug}?color=${encodeURIComponent(selectedColor)}`
                  : `/product/${product.slug}`
              }
              onClick={onClose}
              className="inline-flex w-full items-center justify-center gap-1.5 py-2 text-sm font-medium text-ink-secondary transition-colors hover:text-ink-primary"
            >
              View full product details
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
