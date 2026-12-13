"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Clock, Loader2, Search, X } from "lucide-react";
import { formatCurrency } from "@spread/shared/domain";
import { Dialog, Input } from "@spread/ui";
import {
  clearRecentSearches,
  pushRecentSearch,
  readRecentSearches,
} from "@/lib/guest-cart";
import { getProductDisplayPrice } from "@/lib/product-pricing";
import type { CategoryWithCount, StorefrontProduct } from "@/lib/types";
import { useCartWishlist } from "./cart-wishlist-provider";
import { triggerNavigationProgress } from "./navigation-progress";
import { StoreImage } from "./store-image";

export interface SearchModalProps {
  open: boolean;
  onClose: () => void;
}

export function SearchModal({ open, onClose }: SearchModalProps) {
  const router = useRouter();
  const { currency } = useCartWishlist();
  const [query, setQuery] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [products, setProducts] = React.useState<StorefrontProduct[]>([]);
  const [categories, setCategories] = React.useState<CategoryWithCount[]>([]);
  const [total, setTotal] = React.useState(0);
  const [recentSearches, setRecentSearches] = React.useState<string[]>([]);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setRecentSearches(readRecentSearches());
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
    return () => window.clearTimeout(id);
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      setLoading(true);
      setSearchError(null);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal, cache: "no-store" }
        );
        const data = (await res.json().catch(() => ({}))) as {
          products?: StorefrontProduct[];
          categories?: CategoryWithCount[];
          total?: number;
          error?: string;
        };
        if (!res.ok) {
          setSearchError(data.error ?? "Search is temporarily unavailable. Please try again.");
          return;
        }
        setProducts(data.products ?? []);
        setCategories(data.categories ?? []);
        setTotal(data.total ?? 0);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setSearchError("Network error while searching. Please check your connection.");
          setProducts([]);
        }
      } finally {
        setLoading(false);
      }
    }, trimmed ? 220 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const navigateToSearch = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setRecentSearches(pushRecentSearch(clean));
    onClose();
    triggerNavigationProgress();
    router.push(`/shop?q=${encodeURIComponent(clean)}`);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (query.trim()) {
      navigateToSearch(query);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      header={
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <Input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products, brands, SKUs, or categories..."
            aria-label="Search Famous Fashion Hub catalogue"
            inputSize="lg"
            leftIcon={
              loading ? (
                <Loader2 className="h-4 w-4 animate-spin text-accent" />
              ) : (
                <Search className="h-4 w-4" />
              )
            }
            rightIcon={
              query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    inputRef.current?.focus();
                  }}
                  aria-label="Clear search query"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-ink-secondary hover:bg-bg-secondary hover:text-ink-primary"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : undefined
            }
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-border-subtle text-ink-secondary transition-colors hover:bg-bg-secondary hover:text-ink-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </form>
      }
    >
      <div className="space-y-6">
        {searchError ? (
          <div
            role="alert"
            className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]"
          >
            {searchError}
          </div>
        ) : null}
        {!query.trim() ? (
          <>
            {recentSearches.length > 0 ? (
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-secondary">
                    Recent searches
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      clearRecentSearches();
                      setRecentSearches([]);
                    }}
                    className="text-xs font-medium text-ink-secondary transition-colors hover:text-ink-primary"
                  >
                    Clear history
                  </button>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {recentSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => navigateToSearch(term)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-bg-secondary px-3 py-1.5 text-xs font-medium text-ink-primary transition-colors hover:border-[#CFD4DF]"
                    >
                      <Clock className="h-3 w-3 text-ink-secondary" aria-hidden="true" />
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {categories.length > 0 ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-secondary">
                  Browse categories
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {categories.map((cat) => (
                    <Link
                      key={cat.id}
                      href={`/category/${cat.slug}`}
                      onClick={onClose}
                      className="flex items-center justify-between rounded-md border border-border-subtle px-3 py-2.5 text-sm font-medium text-ink-primary transition-colors hover:bg-bg-secondary"
                    >
                      <span className="truncate">{cat.name}</span>
                      <span className="spread-tabular text-xs text-ink-secondary">
                        {cat.product_count}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-ink-secondary">
                Type a product name, brand, or SKU to search the catalogue.
              </p>
            )}
          </>
        ) : loading && products.length === 0 ? (
          <div className="py-8 text-center text-sm text-ink-secondary">
            Searching Famous Fashion Hub catalogue...
          </div>
        ) : products.length === 0 && categories.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-semibold text-ink-primary">
              No results found for &ldquo;{query.trim()}&rdquo;
            </p>
            <p className="mt-1 text-sm text-ink-secondary">
              Try a different keyword or browse all products in the shop.
            </p>
            <Link
              href="/shop"
              onClick={onClose}
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:text-accent-hover"
            >
              Explore full catalogue
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            {categories.length > 0 ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-secondary">
                  Matching categories
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {categories.map((cat) => (
                    <Link
                      key={cat.id}
                      href={`/category/${cat.slug}`}
                      onClick={onClose}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-bg-secondary px-3 py-1.5 text-xs font-medium text-ink-primary transition-colors hover:border-[#CFD4DF]"
                    >
                      {cat.name}
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}

            {products.length > 0 ? (
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-secondary">
                    Products
                  </p>
                  <button
                    type="button"
                    onClick={() => navigateToSearch(query)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover"
                  >
                    View all {total > 0 ? `(${total})` : ""}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <ul className="mt-2.5 divide-y divide-border-subtle rounded-lg border border-border-subtle">
                  {products.map((product) => {
                    const { sellingPrice, originalPrice } = getProductDisplayPrice(product);
                    const thumbSrc =
                      product.main_image_url ||
                      product.images?.find((img) => img.is_primary)?.image_url ||
                      product.images?.[0]?.image_url ||
                      null;
                    return (
                      <li key={product.id}>
                        <Link
                          href={`/product/${product.slug}`}
                          onClick={() => {
                            pushRecentSearch(query.trim());
                            onClose();
                          }}
                          className="flex items-center gap-3.5 p-2.5 transition-colors hover:bg-bg-secondary"
                        >
                          <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded-sm border border-border-subtle bg-bg-secondary">
                            <StoreImage
                              src={thumbSrc}
                              alt={product.name}
                              fill
                              sizes="44px"
                              objectPosition="top"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            {product.brand ? (
                              <p className="text-[11px] font-medium uppercase tracking-[0.05em] text-ink-secondary">
                                {product.brand}
                              </p>
                            ) : null}
                            <p className="truncate text-sm font-medium text-ink-primary">
                              {product.name}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="spread-tabular text-sm font-semibold text-ink-primary">
                              {formatCurrency(sellingPrice, currency)}
                            </p>
                            {originalPrice ? (
                              <p className="spread-tabular text-xs text-ink-secondary line-through">
                                {formatCurrency(originalPrice, currency)}
                              </p>
                            ) : null}
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </Dialog>
  );
}
