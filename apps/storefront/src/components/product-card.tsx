"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, Eye, Heart } from "lucide-react";
import {
  extractDistinctColors,
  formatCurrency,
  getProductStockStatus,
  normalizeColorKey,
  resolveColorSwatchHex,
  resolveImageForColor,
} from "@spread/shared";
import { Badge, cn } from "@spread/ui";
import { getProductDisplayPrice } from "@/lib/product-pricing";
import type { StorefrontProduct } from "@/lib/types";
import { useCartWishlist } from "./cart-wishlist-provider";
import { QuickViewModal } from "./quick-view-modal";
import { StoreImage } from "./store-image";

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
  const { currency: contextCurrency, isWishlisted, toggleWishlist } = useCartWishlist();
  const [quickViewOpen, setQuickViewOpen] = React.useState(false);
  const [previewColor, setPreviewColor] = React.useState<string | null>(null);

  React.useEffect(() => {
    setPreviewColor(null);
  }, [selectedColor, product.id]);

  const effectiveCurrency = currency ?? contextCurrency;
  const saved = isWishlisted(product.id);

  const { sellingPrice, originalPrice, discountPercent } = React.useMemo(
    () => getProductDisplayPrice(product),
    [product]
  );

  const stockStatus = React.useMemo(
    () => getProductStockStatus(product, product.variants),
    [product]
  );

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

  const productHref = activeColor
    ? `/product/${product.slug}?color=${encodeURIComponent(activeColor)}`
    : `/product/${product.slug}`;
  const hasPrimaryBadge =
    stockStatus !== "out_of_stock" && (product.is_bestseller || isNew);

  return (
    <>
      <article className="ffh-editorial-card group flex flex-col rounded-2xl border border-border-subtle bg-white p-2 sm:p-2.5">
        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-xl border border-border-subtle/80 bg-bg-secondary shadow-subtle">
          <Link
            href={productHref}
            prefetch={true}
            className="block h-full w-full"
            aria-label={product.name}
          >
            <StoreImage
              src={primaryImage}
              alt={product.name}
              fill
              priority={priority}
              objectPosition="top"
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              className="object-top transition-transform duration-500 ease-out group-hover:scale-[1.04]"
            />
          </Link>

          {/* Editorial status badges — crisp white & royal blue, restrained on mobile */}
          <div className="pointer-events-none absolute left-2 top-2 right-12 flex flex-wrap items-center gap-1 sm:left-2.5 sm:top-2.5 sm:right-14 sm:gap-1.5">
            {stockStatus === "out_of_stock" ? (
              <Badge
                variant="default"
                size="sm"
                className="px-2 font-mono text-[9.5px] font-bold uppercase tracking-[0.06em] leading-4 sm:text-[10px] sm:leading-5"
              >
                Sold out
              </Badge>
            ) : (
              <>
                {product.is_bestseller ? (
                  <Badge
                    variant="default"
                    size="sm"
                    className="px-2 font-mono text-[9.5px] font-bold uppercase tracking-[0.06em] leading-4 sm:text-[10px] sm:leading-5"
                  >
                    Bestseller
                  </Badge>
                ) : isNew ? (
                  <Badge
                    variant="accent"
                    size="sm"
                    className="border-accent/25 bg-white/95 px-2 font-mono text-[9.5px] font-bold uppercase tracking-[0.06em] text-accent leading-4 shadow-subtle backdrop-blur-sm sm:text-[10px] sm:leading-5"
                  >
                    New Drop
                  </Badge>
                ) : null}
                {discountPercent > 0 ? (
                  <Badge
                    variant="accent"
                    size="sm"
                    className={cn(
                      "border-transparent bg-accent px-2 font-mono text-[9.5px] font-bold uppercase tracking-[0.04em] text-white leading-4 shadow-subtle sm:text-[10px] sm:leading-5",
                      hasPrimaryBadge && "hidden sm:inline-flex"
                    )}
                  >
                    -{discountPercent}%
                  </Badge>
                ) : null}
              </>
            )}
          </div>

          {/* Wishlist toggle — crisp opaque surface with tactile feedback */}
          <button
            type="button"
            onClick={handleToggleWishlist}
            aria-label={
              saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`
            }
            aria-pressed={saved}
            className={cn(
              "absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full border bg-white/95 shadow-card backdrop-blur-md transition-all duration-150 hover:scale-[1.08] hover:shadow-elevated active:scale-95 sm:right-2.5 sm:top-2.5 sm:h-9 sm:w-9",
              saved
                ? "border-[#FECACA] text-[#DC2626]"
                : "border-border-subtle text-ink-secondary hover:border-accent hover:text-accent"
            )}
          >
            <Heart
              className={cn("h-4 w-4 transition-transform duration-150", saved && "fill-current")}
              aria-hidden="true"
            />
          </button>

          {/* Quick View trigger — desktop/tablet hover & focus overlay */}
          <div className="hidden sm:block sm:absolute sm:inset-x-2.5 sm:bottom-2.5 sm:opacity-0 sm:transition-all sm:duration-200 sm:translate-y-1.5 sm:group-hover:translate-y-0 sm:group-hover:opacity-100 sm:focus-within:translate-y-0 sm:focus-within:opacity-100">
            <button
              type="button"
              onClick={handleOpenQuickView}
              className="ffh-glass-surface inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-accent/25 px-3 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-ink-primary transition-all duration-150 hover:border-accent hover:bg-accent hover:text-white hover:shadow-glow-accent active:scale-[0.98]"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Quick View
            </button>
          </div>
        </div>

        {/* Framed Editorial Metadata Footer */}
        <div className="flex flex-1 flex-col justify-between px-1 pb-1 pt-2.5 sm:px-1.5 sm:pt-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="truncate font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-ink-muted">
                {product.brand || product.category?.name || "Collection"}
              </p>
              {stockStatus === "low_stock" ? (
                <span className="shrink-0 font-mono text-[9.5px] font-bold uppercase tracking-[0.06em] text-status-warning">
                  Low stock
                </span>
              ) : null}
            </div>
            <Link
              href={productHref}
              prefetch={true}
              className="mt-1 line-clamp-2 font-display text-[13.5px] font-semibold leading-snug text-ink-primary transition-colors group-hover:text-accent sm:text-[14.5px]"
            >
              {product.name}
            </Link>

            {productColors.length > 1 && hasColorLinkedImages ? (
              <div
                className="mt-2 flex flex-wrap items-center gap-1.5"
                aria-label={`Available colours for ${product.name}`}
              >
                {productColors.slice(0, 6).map((color) => {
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
                        "inline-flex h-4 w-4 items-center justify-center rounded-full border transition-transform hover:scale-110",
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
                {productColors.length > 6 ? (
                  <span className="text-[10px] font-medium text-ink-muted">
                    +{productColors.length - 6}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border-subtle/75 pt-2">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="spread-tabular text-sm font-bold text-accent sm:text-[15px]">
                {formatCurrency(sellingPrice, effectiveCurrency)}
              </span>
              {originalPrice ? (
                <span className="spread-tabular text-xs text-ink-muted line-through">
                  {formatCurrency(originalPrice, effectiveCurrency)}
                </span>
              ) : null}
            </div>
            <Link
              href={productHref}
              tabIndex={-1}
              aria-hidden="true"
              className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent transition-colors group-hover:bg-accent group-hover:text-white sm:inline-flex"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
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
