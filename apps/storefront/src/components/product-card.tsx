"use client";

import * as React from "react";
import Link from "next/link";
import { Eye, Heart } from "lucide-react";
import {
  formatCurrency,
  getEffectiveVariantPrice,
  getProductStockStatus,
} from "@spread/shared";
import { Badge, cn } from "@spread/ui";
import type { StorefrontProduct } from "@/lib/types";
import { useCartWishlist } from "./cart-wishlist-provider";
import { QuickViewModal } from "./quick-view-modal";
import { StoreImage } from "./store-image";

export interface ProductCardProps {
  product: StorefrontProduct;
  currency?: string;
  priority?: boolean;
}

const NEW_ARRIVAL_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function ProductCardInner({ product, currency, priority = false }: ProductCardProps) {
  const { currency: contextCurrency, isWishlisted, toggleWishlist } = useCartWishlist();
  const [quickViewOpen, setQuickViewOpen] = React.useState(false);

  const effectiveCurrency = currency ?? contextCurrency;
  const saved = isWishlisted(product.id);

  const { sellingPrice, originalPrice, discountPercent } = React.useMemo(
    () => getEffectiveVariantPrice(product),
    [product]
  );

  const stockStatus = React.useMemo(
    () => getProductStockStatus(product, product.variants),
    [product]
  );

  const isNew = React.useMemo(() => {
    const createdMs = new Date(product.created_at).getTime();
    if (!Number.isFinite(createdMs)) return false;
    return Date.now() - createdMs <= NEW_ARRIVAL_WINDOW_MS;
  }, [product.created_at]);

  const primaryImage = React.useMemo(
    () =>
      product.main_image_url ||
      product.images.find((i) => i.is_primary)?.image_url ||
      product.images[0]?.image_url ||
      null,
    [product.images, product.main_image_url]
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

  const productHref = `/product/${product.slug}`;

  return (
    <>
      <article className="group flex flex-col">
        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-lg border border-border-subtle bg-bg-secondary">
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
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              className="transition-transform duration-300 group-hover:scale-[1.03]"
            />
          </Link>

          {/* Status & editorial badges */}
          <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
            {stockStatus === "out_of_stock" ? (
              <Badge variant="default" size="sm">
                Sold out
              </Badge>
            ) : (
              <>
                {product.is_bestseller ? (
                  <Badge variant="default" size="sm">
                    Bestseller
                  </Badge>
                ) : isNew ? (
                  <Badge variant="secondary" size="sm" className="bg-bg-primary/95">
                    New
                  </Badge>
                ) : null}
                {discountPercent > 0 ? (
                  <Badge variant="accent" size="sm">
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
              "absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full border bg-bg-primary/95 shadow-subtle transition-all duration-150 active:scale-95",
              saved
                ? "border-[#FECACA] text-[#DC2626]"
                : "border-border-subtle text-ink-secondary hover:text-ink-primary"
            )}
          >
            <Heart
              className={cn("h-4 w-4 transition-transform duration-150", saved && "fill-current")}
              aria-hidden="true"
            />
          </button>

          {/* Quick View trigger */}
          <div className="absolute inset-x-2.5 bottom-2.5 opacity-100 transition-opacity duration-150 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
            <button
              type="button"
              onClick={handleOpenQuickView}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-border-subtle bg-bg-primary/95 px-3 text-xs font-medium text-ink-primary shadow-card transition-all duration-150 hover:bg-bg-primary active:scale-[0.98]"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Quick View
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-1 flex-col justify-between gap-1 px-0.5">
          <div>
            {product.brand || product.category ? (
              <p className="truncate text-[11.5px] font-medium uppercase tracking-[0.06em] text-ink-secondary">
                {product.brand || product.category?.name}
              </p>
            ) : null}
            <Link
              href={productHref}
              prefetch={true}
              className="mt-0.5 line-clamp-2 text-sm font-medium leading-snug text-ink-primary transition-colors hover:text-accent"
            >
              {product.name}
            </Link>
          </div>

          <div className="mt-1 flex flex-wrap items-baseline gap-2">
            <span className="spread-tabular text-sm font-semibold text-ink-primary">
              {formatCurrency(sellingPrice, effectiveCurrency)}
            </span>
            {originalPrice ? (
              <span className="spread-tabular text-xs text-ink-secondary line-through">
                {formatCurrency(originalPrice, effectiveCurrency)}
              </span>
            ) : null}
            {stockStatus === "low_stock" ? (
              <span className="text-[11px] font-medium text-[#B45309]">Low stock</span>
            ) : null}
          </div>
        </div>
      </article>

      {quickViewOpen ? (
        <QuickViewModal
          product={product}
          open={quickViewOpen}
          onClose={handleCloseQuickView}
        />
      ) : null}
    </>
  );
}

export const ProductCard = React.memo(ProductCardInner);
ProductCard.displayName = "ProductCard";
