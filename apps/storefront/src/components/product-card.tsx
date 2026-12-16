"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Eye, Heart, Loader2, ShoppingBag } from "lucide-react";
import {
  extractDistinctColors,
  formatCurrency,
  getProductStockStatus,
  isVariantPurchasable,
  normalizeColorKey,
  resolveColorSwatchHex,
  resolveImageForColor,
} from "@spread/shared/domain";
import { Badge, cn } from "@spread/ui";
import { getProductDisplayPrice } from "@/lib/product-pricing";
import type { StorefrontProduct } from "@/lib/types";
import { useProductCardActions } from "./cart-wishlist-provider";
import { StoreImage } from "./store-image";

const QuickViewModal = dynamic(
  () => import("./quick-view-modal").then((mod) => mod.QuickViewModal),
  { ssr: false }
);

export interface ProductCardProps {
  product: StorefrontProduct;
  currency?: string;
  priority?: boolean;
  /** Optional server-computed override; defaults to server-hydrated `product.is_new` */
  isNew?: boolean;
  /** Optional active colour filter from catalog to preview matching colour photo */
  selectedColor?: string;
}

function ProductCardInner({
  product,
  currency,
  priority = false,
  isNew: isNewProp,
  selectedColor,
}: ProductCardProps) {
  const {
    currency: contextCurrency,
    wishlistSet,
    toggleWishlist,
    addToCart,
  } = useProductCardActions();
  const [quickViewOpen, setQuickViewOpen] = React.useState(false);
  const [previewColor, setPreviewColor] = React.useState<string | null>(null);
  const [addingDirect, setAddingDirect] = React.useState(false);
  const addingDirectRef = React.useRef(false);

  React.useEffect(() => {
    setPreviewColor(null);
  }, [selectedColor, product.id]);

  const effectiveCurrency = currency ?? contextCurrency;
  const saved = wishlistSet.has(product.id);

  const { sellingPrice, originalPrice, discountPercent } = React.useMemo(
    () => getProductDisplayPrice(product),
    [product]
  );

  const stockStatus = React.useMemo(
    () => getProductStockStatus(product, product.variants),
    [product]
  );

  const purchasableVariants = React.useMemo(
    () =>
      product.variants.filter(
        (v) =>
          isVariantPurchasable({
            stockQuantity: v.stock_quantity,
            trackInventory: product.track_inventory,
            continueSellingOutOfStock: product.continue_selling_out_of_stock,
            isAvailable: v.is_available,
            productStatus: product.product_status,
          }).purchasable
      ),
    [product]
  );

  const singleDirectVariant =
    product.variants.length === 1 && purchasableVariants.length === 1
      ? purchasableVariants[0]!
      : null;

  const isNew = isNewProp ?? Boolean(product.is_new);

  const productColors = React.useMemo(
    () => extractDistinctColors(product.variants),
    [product.variants]
  );

  const hasColorLinkedImages = React.useMemo(
    () => product.images.some((img) => Boolean(normalizeColorKey(img.color))),
    [product.images]
  );

  const activeColor = previewColor ?? selectedColor ?? null;

  const primaryImage = React.useMemo(
    () => resolveImageForColor(product.images, activeColor, product.main_image_url),
    [activeColor, product.images, product.main_image_url]
  );

  const handleToggleWishlist = React.useCallback(() => {
    void toggleWishlist(product.id, product.name);
  }, [product.id, product.name, toggleWishlist]);

  const handleOpenQuickView = React.useCallback(() => {
    setQuickViewOpen(true);
  }, []);

  const handleCloseQuickView = React.useCallback(() => {
    setQuickViewOpen(false);
  }, []);

  const handleCardCartAction = React.useCallback(async () => {
    if (stockStatus === "out_of_stock") return;
    if (!singleDirectVariant) {
      setQuickViewOpen(true);
      return;
    }
    if (addingDirectRef.current) return;
    addingDirectRef.current = true;
    setAddingDirect(true);
    try {
      await addToCart(singleDirectVariant.id, 1);
    } finally {
      addingDirectRef.current = false;
      setAddingDirect(false);
    }
  }, [addToCart, singleDirectVariant, stockStatus]);

  const productHref = activeColor
    ? `/product/${product.slug}?color=${encodeURIComponent(activeColor)}`
    : `/product/${product.slug}`;
  const hasPrimaryBadge =
    stockStatus !== "out_of_stock" && (product.is_bestseller || isNew);

  return (
    <>
      <article className="ffh-editorial-card group flex h-full flex-col rounded-xl border border-border-subtle bg-white p-1.5 sm:p-2">
        {/* Medium-sized 3:4 portrait media frame */}
        <div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg border border-border-subtle/75 bg-bg-secondary shadow-subtle">
          <Link
            href={productHref}
            className="block h-full w-full"
            aria-label={product.name}
          >
            <StoreImage
              src={primaryImage}
              alt={product.name}
              fill
              priority={priority}
              objectPosition="top"
              sizes="(max-width: 640px) 48vw, (max-width: 1024px) 32vw, (max-width: 1280px) 24vw, 20vw"
              className="transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            />
          </Link>

          {/* Compact status badges */}
          <div className="pointer-events-none absolute left-1.5 top-1.5 right-10 flex flex-wrap items-center gap-1 sm:left-2 sm:top-2 sm:right-11">
            {stockStatus === "out_of_stock" ? (
              <Badge
                variant="default"
                size="sm"
                className="px-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.05em] leading-4 sm:text-[9.5px]"
              >
                Sold out
              </Badge>
            ) : (
              <>
                {product.is_bestseller ? (
                  <Badge
                    variant="default"
                    size="sm"
                    className="px-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.05em] leading-4 sm:text-[9.5px]"
                  >
                    Bestseller
                  </Badge>
                ) : isNew ? (
                  <Badge
                    variant="accent"
                    size="sm"
                    className="border-accent/25 bg-white/95 px-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.05em] text-accent leading-4 shadow-subtle sm:text-[9.5px]"
                  >
                    New
                  </Badge>
                ) : null}
                {discountPercent > 0 ? (
                  <Badge
                    variant="accent"
                    size="sm"
                    className={cn(
                      "border-transparent bg-accent px-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.04em] text-white leading-4 shadow-subtle sm:text-[9.5px]",
                      hasPrimaryBadge && "hidden sm:inline-flex"
                    )}
                  >
                    -{discountPercent}%
                  </Badge>
                ) : null}
              </>
            )}
          </div>

          {/* Wishlist toggle */}
          <button
            type="button"
            onClick={handleToggleWishlist}
            aria-label={
              saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`
            }
            aria-pressed={saved}
            className={cn(
              "absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full border bg-white/95 shadow-card transition-transform duration-150 hover:scale-[1.06] active:scale-95 sm:right-2 sm:top-2 sm:h-8 sm:w-8",
              saved
                ? "border-[#FECACA] text-[#DC2626]"
                : "border-border-subtle text-ink-secondary hover:border-accent hover:text-accent"
            )}
          >
            <Heart
              className={cn("h-3.5 w-3.5 transition-transform duration-150", saved && "fill-current")}
              aria-hidden="true"
            />
          </button>

          {/* Desktop Quick View hover trigger */}
          <div className="hidden sm:block sm:absolute sm:inset-x-2 sm:bottom-2 sm:opacity-0 sm:transition-all sm:duration-200 sm:translate-y-1 sm:group-hover:translate-y-0 sm:group-hover:opacity-100 sm:focus-within:translate-y-0 sm:focus-within:opacity-100">
              <button
              type="button"
              onClick={handleOpenQuickView}
              className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-accent/25 bg-white/95 px-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.07em] text-ink-primary shadow-subtle transition-all duration-150 hover:border-accent hover:bg-accent hover:text-white active:scale-[0.98]"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Quick View
            </button>
          </div>
        </div>

        {/* Balanced Metadata & Medium Add-to-Cart Footer */}
        <div className="flex flex-1 flex-col justify-between px-1 pb-1 pt-2 sm:pt-2.5">
          <div>
            <div className="flex items-center justify-between gap-1.5">
              <p className="truncate font-mono text-[9.5px] font-bold uppercase tracking-[0.07em] text-ink-muted">
                {product.brand || product.category?.name || "Collection"}
              </p>
              {stockStatus === "low_stock" ? (
                <span className="shrink-0 font-mono text-[9px] font-bold uppercase tracking-[0.05em] text-status-warning">
                  Low stock
                </span>
              ) : null}
            </div>

            <Link
              href={productHref}
              className="mt-1 line-clamp-2 min-h-[2.35rem] font-display text-[13px] font-semibold leading-snug text-ink-primary transition-colors group-hover:text-accent sm:text-[13.5px]"
            >
              {product.name}
            </Link>

            {productColors.length > 1 && hasColorLinkedImages ? (
              <div
                className="mt-1.5 flex flex-wrap items-center gap-1.5"
                aria-label={`Available colours for ${product.name}`}
              >
                {productColors.slice(0, 5).map((color) => {
                  const hex = resolveColorSwatchHex(color);
                  const isActive =
                    normalizeColorKey(activeColor) === normalizeColorKey(color);
                  return (
                    <button
                      key={color}
                      type="button"
                      title={`Preview ${color}`}
                      aria-label={`Preview ${product.name} in ${color}`}
                      aria-pressed={isActive}
                      onClick={() => setPreviewColor(color)}
                      className={cn(
                        "inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border transition-transform hover:scale-110",
                        isActive
                          ? "border-accent ring-2 ring-accent/30"
                          : "border-black/20"
                      )}
                      style={
                        hex
                          ? { backgroundColor: hex }
                          : {
                              backgroundImage:
                                "conic-gradient(from 45deg, #2563EB, #60A5FA, #111318, #E2E8F0)",
                            }
                      }
                    />
                  );
                })}
                {productColors.length > 5 ? (
                  <span className="text-[10px] font-medium text-ink-muted">
                    +{productColors.length - 5}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="mt-2 space-y-2 border-t border-border-subtle/70 pt-2">
            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <span className="spread-tabular text-sm font-bold text-accent">
                {formatCurrency(sellingPrice, effectiveCurrency)}
              </span>
              {originalPrice ? (
                <span className="spread-tabular text-[11.5px] text-ink-muted line-through">
                  {formatCurrency(originalPrice, effectiveCurrency)}
                </span>
              ) : null}
            </div>

            <button
              type="button"
              disabled={stockStatus === "out_of_stock" || addingDirect}
              onClick={() => void handleCardCartAction()}
              className={cn(
                "inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-all duration-150 active:scale-[0.98]",
                stockStatus === "out_of_stock"
                  ? "cursor-not-allowed border-border-subtle bg-bg-secondary text-ink-muted"
                  : "border-accent/20 bg-accent-soft/75 text-accent hover:border-accent hover:bg-accent hover:text-white disabled:opacity-60"
              )}
            >
              {addingDirect ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Adding…</span>
                </>
              ) : stockStatus === "out_of_stock" ? (
                <span>Out of Stock</span>
              ) : (
                <>
                  <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {singleDirectVariant ? "Add to Cart" : "Select Options"}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </article>

      {quickViewOpen ? (
        <QuickViewModal
          product={product}
          open={quickViewOpen}
          onClose={handleCloseQuickView}
          initialColor={activeColor}
        />
      ) : null}
    </>
  );
}

export const ProductCard = React.memo(ProductCardInner);
ProductCard.displayName = "ProductCard";
