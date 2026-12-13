"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronDown, Loader2, Search, SlidersHorizontal, X } from "lucide-react";
import {
  Button,
  cn,
  Drawer,
  EmptyState,
  Input,
  Pagination,
  Switch,
} from "@spread/ui";
import type {
  CatalogQueryParams,
  CatalogResult,
  CatalogSortOption,
  CategoryWithCount,
} from "@/lib/types";
import { ProductCard } from "./product-card";

export interface CatalogViewProps {
  result: CatalogResult;
  categories: CategoryWithCount[];
  currency: string;
  activeFilters: CatalogQueryParams;
  lockedCategorySlug?: string;
}

const SORT_OPTIONS: { label: string; value: CatalogSortOption }[] = [
  { label: "Recommended", value: "recommended" },
  { label: "Newest", value: "newest" },
  { label: "Price: Low to High", value: "price_asc" },
  { label: "Price: High to Low", value: "price_desc" },
  { label: "Popularity", value: "popularity" },
];

export function CatalogView({
  result,
  categories,
  currency,
  activeFilters,
  lockedCategorySlug,
}: CatalogViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = React.useTransition();

  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);
  const [sortMenuOpen, setSortMenuOpen] = React.useState(false);
  const sortMenuRef = React.useRef<HTMLDivElement | null>(null);
  const [searchDraft, setSearchDraft] = React.useState(activeFilters.q ?? "");

  React.useEffect(() => {
    if (!sortMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(event.target as Node)) {
        setSortMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSortMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [sortMenuOpen]);

  const activeSortValue = activeFilters.sort ?? "recommended";
  const activeSortLabel =
    SORT_OPTIONS.find((opt) => opt.value === activeSortValue)?.label ?? "Recommended";
  const [minPriceDraft, setMinPriceDraft] = React.useState(
    activeFilters.minPrice !== undefined ? String(activeFilters.minPrice) : ""
  );
  const [maxPriceDraft, setMaxPriceDraft] = React.useState(
    activeFilters.maxPrice !== undefined ? String(activeFilters.maxPrice) : ""
  );

  React.useEffect(() => {
    setSearchDraft(activeFilters.q ?? "");
    setMinPriceDraft(
      activeFilters.minPrice !== undefined ? String(activeFilters.minPrice) : ""
    );
    setMaxPriceDraft(
      activeFilters.maxPrice !== undefined ? String(activeFilters.maxPrice) : ""
    );
  }, [activeFilters.q, activeFilters.minPrice, activeFilters.maxPrice]);

  const updateParams = React.useCallback(
    (updates: Record<string, string | null | undefined>, resetPage = true) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === undefined || value === "") {
          next.delete(key);
        } else {
          next.set(key, value);
        }
      }
      if (resetPage) {
        next.delete("page");
      }
      const queryString = next.toString();
      startTransition(() => {
        router.push(queryString ? `${pathname}?${queryString}` : pathname);
      });
    },
    [pathname, router, searchParams, startTransition]
  );

  const clearAllFilters = React.useCallback(() => {
    setSearchDraft("");
    setMinPriceDraft("");
    setMaxPriceDraft("");
    startTransition(() => {
      router.push(pathname);
    });
  }, [pathname, router, startTransition]);

  const applyPriceFilter = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const min = minPriceDraft.trim();
    const max = maxPriceDraft.trim();
    updateParams({
      minPrice: min && !Number.isNaN(Number(min)) ? min : null,
      maxPrice: max && !Number.isNaN(Number(max)) ? max : null,
    });
    setMobileFiltersOpen(false);
  };

  const activePills: { key: string; label: string; onRemove: () => void }[] = [];
  if (activeFilters.q) {
    activePills.push({
      key: "q",
      label: `Search: "${activeFilters.q}"`,
      onRemove: () => updateParams({ q: null }),
    });
  }
  if (!lockedCategorySlug && activeFilters.category) {
    const catName =
      categories.find((c) => c.slug === activeFilters.category)?.name ??
      activeFilters.category;
    activePills.push({
      key: "category",
      label: `Category: ${catName}`,
      onRemove: () => updateParams({ category: null }),
    });
  }
  if (activeFilters.minPrice !== undefined || activeFilters.maxPrice !== undefined) {
    const label =
      activeFilters.minPrice !== undefined && activeFilters.maxPrice !== undefined
        ? `Price: ${activeFilters.minPrice}–${activeFilters.maxPrice}`
        : activeFilters.minPrice !== undefined
          ? `Min price: ${activeFilters.minPrice}`
          : `Max price: ${activeFilters.maxPrice}`;
    activePills.push({
      key: "price",
      label,
      onRemove: () => updateParams({ minPrice: null, maxPrice: null }),
    });
  }
  if (activeFilters.inStock) {
    activePills.push({
      key: "inStock",
      label: "In stock only",
      onRemove: () => updateParams({ inStock: null }),
    });
  }
  if (activeFilters.size) {
    activePills.push({
      key: "size",
      label: `Size: ${activeFilters.size}`,
      onRemove: () => updateParams({ size: null }),
    });
  }
  if (activeFilters.color) {
    activePills.push({
      key: "color",
      label: `Colour: ${activeFilters.color}`,
      onRemove: () => updateParams({ color: null }),
    });
  }
  if (activeFilters.featured) {
    activePills.push({
      key: "featured",
      label: "Featured",
      onRemove: () => updateParams({ featured: null }),
    });
  }
  if (activeFilters.bestseller) {
    activePills.push({
      key: "bestseller",
      label: "Bestsellers",
      onRemove: () => updateParams({ bestseller: null }),
    });
  }

  const filterPanelContent = (
    <div className="space-y-6">
      {/* Search within catalog */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          updateParams({ q: searchDraft.trim() || null });
          setMobileFiltersOpen(false);
        }}
        className="space-y-2"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-primary">
          Search
        </p>
        <div className="flex gap-1.5">
          <Input
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="Search..."
            inputSize="sm"
            leftIcon={<Search className="h-3.5 w-3.5" />}
          />
          <Button type="submit" variant="secondary" size="sm">
            Go
          </Button>
        </div>
      </form>

      {/* Categories filter (hidden on locked category route) */}
      {!lockedCategorySlug && categories.length > 0 ? (
        <div className="space-y-2.5 border-t border-border-subtle pt-5">
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-primary">
            Category
          </p>
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => {
                updateParams({ category: null });
                setMobileFiltersOpen(false);
              }}
              className={cn(
                "flex items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm transition-colors",
                !activeFilters.category
                  ? "bg-accent-soft font-medium text-accent"
                  : "text-ink-secondary hover:bg-bg-secondary hover:text-ink-primary"
              )}
            >
              <span>All Categories</span>
            </button>
            {categories.map((cat) => {
              const selected = activeFilters.category === cat.slug;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    updateParams({ category: selected ? null : cat.slug });
                    setMobileFiltersOpen(false);
                  }}
                  className={cn(
                    "flex items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm transition-colors",
                    selected
                      ? "bg-accent-soft font-medium text-accent"
                      : "text-ink-secondary hover:bg-bg-secondary hover:text-ink-primary"
                  )}
                >
                  <span className="truncate">{cat.name}</span>
                  <span className="spread-tabular text-xs opacity-75">
                    {cat.product_count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Price Range */}
      <form
        onSubmit={applyPriceFilter}
        className="space-y-2.5 border-t border-border-subtle pt-5"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-primary">
          Price Range ({currency})
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Input
            type="number"
            min={0}
            inputMode="decimal"
            placeholder="Min"
            inputSize="sm"
            value={minPriceDraft}
            onChange={(e) => setMinPriceDraft(e.target.value)}
            aria-label="Minimum price"
          />
          <Input
            type="number"
            min={0}
            inputMode="decimal"
            placeholder="Max"
            inputSize="sm"
            value={maxPriceDraft}
            onChange={(e) => setMaxPriceDraft(e.target.value)}
            aria-label="Maximum price"
          />
        </div>
        <Button type="submit" variant="outline" size="sm" fullWidth>
          Apply Price
        </Button>
      </form>

      {/* Availability toggle */}
      <div className="border-t border-border-subtle pt-5">
        <Switch
          checked={Boolean(activeFilters.inStock)}
          onCheckedChange={(checked) => {
            updateParams({ inStock: checked ? "true" : null });
            setMobileFiltersOpen(false);
          }}
          size="sm"
          label="In stock only"
          description="Hide sold-out items"
        />
      </div>

      {/* Dynamic Sizes from live DB variants */}
      {result.availableSizes.length > 0 ? (
        <div className="space-y-2.5 border-t border-border-subtle pt-5">
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-primary">
            Size
          </p>
          <div className="flex flex-wrap gap-1.5">
            {result.availableSizes.map((size) => {
              const selected =
                activeFilters.size?.toLowerCase() === size.toLowerCase();
              return (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    updateParams({ size: selected ? null : size });
                    setMobileFiltersOpen(false);
                  }}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                    selected
                      ? "border-accent bg-accent text-white shadow-subtle"
                      : "border-border-subtle bg-bg-primary text-ink-primary hover:border-accent/50 hover:text-accent"
                  )}
                >
                  {size}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Dynamic Colours from live DB variants */}
      {result.availableColors.length > 0 ? (
        <div className="space-y-2.5 border-t border-border-subtle pt-5">
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-primary">
            Colour
          </p>
          <div className="flex flex-wrap gap-1.5">
            {result.availableColors.map((color) => {
              const selected =
                activeFilters.color?.toLowerCase() === color.toLowerCase();
              return (
                <button
                  key={color}
                  type="button"
                  onClick={() => {
                    updateParams({ color: selected ? null : color });
                    setMobileFiltersOpen(false);
                  }}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                    selected
                      ? "border-accent bg-accent text-white shadow-subtle"
                      : "border-border-subtle bg-bg-primary text-ink-primary hover:border-accent/50 hover:text-accent"
                  )}
                >
                  {color}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {activePills.length > 0 ? (
        <div className="border-t border-border-subtle pt-5">
          <Button
            variant="ghost"
            size="sm"
            fullWidth
            onClick={() => {
              clearAllFilters();
              setMobileFiltersOpen(false);
            }}
          >
            Clear All Filters
          </Button>
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      {/* Desktop sidebar */}
      <aside className="hidden lg:col-span-3 lg:block">
        <div className="sticky top-24 rounded-lg border border-border-subtle bg-bg-primary p-5">
          {filterPanelContent}
        </div>
      </aside>

      {/* Main products area */}
      <div className="lg:col-span-9">
        {/* Toolbar */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-4">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="md"
              leftIcon={<SlidersHorizontal className="h-4 w-4" />}
              onClick={() => setMobileFiltersOpen(true)}
              className="h-11 px-3.5 lg:hidden"
            >
              Filters
              {activePills.length > 0 ? ` (${activePills.length})` : ""}
            </Button>
            <p className="spread-tabular inline-flex items-center gap-2 text-sm text-ink-secondary">
              <span>
                {result.total} {result.total === 1 ? "product" : "products"}
              </span>
              {isPending ? (
                <span
                  role="status"
                  aria-live="polite"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-accent"
                >
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Updating…
                </span>
              ) : null}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span
              id="catalog-sort-label"
              className="hidden text-xs font-medium text-ink-secondary sm:inline"
            >
              Sort by
            </span>
            <div className="relative w-44 sm:w-48" ref={sortMenuRef}>
              <button
                id="catalog-sort"
                type="button"
                aria-labelledby="catalog-sort-label catalog-sort"
                aria-haspopup="listbox"
                aria-expanded={sortMenuOpen}
                onClick={() => setSortMenuOpen((prev) => !prev)}
                className="flex h-11 w-full items-center justify-between gap-2 rounded-md border border-border-subtle bg-bg-primary px-3 text-sm font-medium text-ink-primary shadow-subtle transition-colors duration-150 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 sm:h-10"
              >
                <span className="truncate">{activeSortLabel}</span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-ink-muted transition-transform duration-150",
                    sortMenuOpen && "rotate-180"
                  )}
                  aria-hidden="true"
                />
              </button>

              {sortMenuOpen ? (
                <ul
                  role="listbox"
                  aria-label="Sort products"
                  className="spread-animate-dropdown absolute right-0 top-full z-30 mt-1.5 w-full min-w-[196px] rounded-lg border border-border-subtle bg-bg-primary p-1.5 shadow-modal"
                >
                  {SORT_OPTIONS.map((opt) => {
                    const selected = opt.value === activeSortValue;
                    return (
                      <li key={opt.value} role="option" aria-selected={selected}>
                        <button
                          type="button"
                          onClick={() => {
                            setSortMenuOpen(false);
                            if (!selected) {
                              updateParams({ sort: opt.value });
                            }
                          }}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-sm px-2.5 py-2 text-left text-sm transition-colors",
                            selected
                              ? "bg-bg-secondary font-semibold text-ink-primary"
                              : "text-ink-secondary hover:bg-bg-secondary hover:text-ink-primary"
                          )}
                        >
                          <span className="truncate">{opt.label}</span>
                          {selected ? (
                            <Check className="h-3.5 w-3.5 shrink-0 text-ink-primary" aria-hidden="true" />
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          </div>
        </div>

        {/* Active filter pills */}
        {activePills.length > 0 ? (
          <div className="mb-5 flex flex-wrap items-center gap-2">
            {activePills.map((pill) => (
              <span
                key={pill.key}
                className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-bg-secondary py-1 pl-3 pr-1.5 text-xs font-medium text-ink-primary"
              >
                {pill.label}
                <button
                  type="button"
                  onClick={pill.onRemove}
                  aria-label={`Remove filter ${pill.label}`}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-bg-tertiary hover:text-ink-primary"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex h-7 items-center rounded-full px-2.5 text-xs font-medium text-accent transition-colors hover:bg-accent-soft hover:text-accent-hover"
            >
              Clear all
            </button>
          </div>
        ) : null}

        {/* Product Grid or EmptyState */}
        <div
          aria-busy={isPending}
          className={cn(
            "transition-opacity duration-150",
            isPending && "pointer-events-none opacity-60"
          )}
        >
          {result.products.length > 0 ? (
            <>
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
                {result.products.map((product, index) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    currency={currency}
                    priority={index < 2}
                    selectedColor={activeFilters.color}
                  />
                ))}
              </div>

              {result.totalPages > 1 ? (
                <div className="mt-10 border-t border-border-subtle pt-6">
                  <Pagination
                    page={result.page}
                    totalPages={result.totalPages}
                    totalItems={result.total}
                    pageSize={result.pageSize}
                    itemLabel="products"
                    onPageChange={(nextPage) =>
                      updateParams({ page: String(nextPage) }, false)
                    }
                  />
                </div>
              ) : null}
            </>
          ) : (
            <EmptyState
              title="No matching products found"
              description={
                activePills.length > 0
                  ? "Try adjusting or clearing your active filters to see more products."
                  : "There are no published products available in this collection yet."
              }
              action={
                activePills.length > 0 ? (
                  <Button variant="outline" onClick={clearAllFilters}>
                    Clear Filters
                  </Button>
                ) : undefined
              }
            />
          )}
        </div>
      </div>

      {/* Mobile filter Drawer */}
      <Drawer
        open={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        side="left"
        size="sm"
        title="Filter Catalogue"
      >
        {filterPanelContent}
      </Drawer>
    </div>
  );
}
