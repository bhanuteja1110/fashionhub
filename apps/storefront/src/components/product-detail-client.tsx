"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Minus,
  Plus,
  Ruler,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Wallet,
  Zap,
  ZoomIn,
} from "lucide-react";
import {
  formatCurrency,
  getEffectiveVariantPrice,
  getGalleryImagesForColor,
  getVariantColorValue,
  getVariantStockStatus,
  isColorAttributeKey,
  isVariantPurchasable,
  normalizeColorKey,
  resolveColorSwatchHex,
  type StoreSettings,
} from "@spread/shared";
import {
  Badge,
  Button,
  cn,
  Dialog,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@spread/ui";
import type { StorefrontProduct } from "@/lib/types";
import { useCartWishlist } from "./cart-wishlist-provider";
import { triggerNavigationProgress } from "./navigation-progress";
import {
  extractAttributeKeys,
  getValuesForAttribute,
} from "./quick-view-modal";
import { StoreImage } from "./store-image";

export interface ProductDetailClientProps {
  product: StorefrontProduct;
  settings: StoreSettings;
}

export function ProductDetailClient({
  product,
  settings,
}: ProductDetailClientProps) {
  const router = useRouter();
  const { addToCart, toggleWishlist, isWishlisted } = useCartWishlist();
  const currency = settings.currency || "INR";

  const [activeImageIdx, setActiveImageIdx] = React.useState(0);
  const [lightboxOpen, setLightboxOpen] = React.useState(false);
  const [sizeGuideOpen, setSizeGuideOpen] = React.useState(false);

  const variants = product.variants;
  const attributeKeys = React.useMemo(() => extractAttributeKeys(variants), [variants]);

  const defaultVariant = React.useMemo(() => {
    return (
      variants.find((v) =>
        isVariantPurchasable({
          stockQuantity: v.stock_quantity,
          trackInventory: product.track_inventory,
          continueSellingOutOfStock: product.continue_selling_out_of_stock,
          isAvailable: v.is_available,
          productStatus: product.product_status,
        }).purchasable
      ) ?? variants[0] ?? null
    );
  }, [product, variants]);

  const [selectedAttrs, setSelectedAttrs] = React.useState<Record<string, string>>(
    defaultVariant?.attributes ?? {}
  );
  const [quantity, setQuantity] = React.useState(1);
  const [addingToCart, setAddingToCart] = React.useState(false);
  const [buyingNow, setBuyingNow] = React.useState(false);
  const addingRef = React.useRef(false);

  // Honor optional ?color=... deep link from catalog/product-card swatches while keeping ISR static
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const requestedColor = new URLSearchParams(window.location.search).get("color")?.trim();
    if (!requestedColor) return;
    const targetKey = normalizeColorKey(requestedColor);
    if (!targetKey) return;

    const matchingVariant =
      variants.find(
        (v) =>
          normalizeColorKey(getVariantColorValue(v.attributes)) === targetKey &&
          isVariantPurchasable({
            stockQuantity: v.stock_quantity,
            trackInventory: product.track_inventory,
            continueSellingOutOfStock: product.continue_selling_out_of_stock,
            isAvailable: v.is_available,
            productStatus: product.product_status,
          }).purchasable
      ) ??
      variants.find(
        (v) => normalizeColorKey(getVariantColorValue(v.attributes)) === targetKey
      );

    if (matchingVariant?.attributes) {
      setSelectedAttrs(matchingVariant.attributes);
      setActiveImageIdx(0);
    }
  }, [product, variants]);

  const selectedColor = React.useMemo(
    () => getVariantColorValue(selectedAttrs),
    [selectedAttrs]
  );

  // Build ordered deduplicated gallery filtered/prioritized for the selected colour
  const gallery = React.useMemo(
    () =>
      getGalleryImagesForColor(
        product.images,
        selectedColor,
        product.main_image_url,
        product.name
      ),
    [product.images, product.main_image_url, product.name, selectedColor]
  );

  // Map normalized colour -> linked preview thumbnail for colour selector swatches
  const colorThumbnailMap = React.useMemo(() => {
    const map = new Map<string, string>();
    const sorted = [...product.images].sort((a, b) => {
      if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
      return a.display_order - b.display_order;
    });
    for (const img of sorted) {
      const key = normalizeColorKey(img.color);
      if (key && img.image_url && !map.has(key)) {
        map.set(key, img.image_url);
      }
    }
    return map;
  }, [product.images]);

  // Reset gallery index cleanly whenever selected colour changes or gallery shrinks
  const prevColorRef = React.useRef<string | null>(selectedColor);
  React.useEffect(() => {
    if (normalizeColorKey(prevColorRef.current) !== normalizeColorKey(selectedColor)) {
      prevColorRef.current = selectedColor;
      setActiveImageIdx(0);
      return;
    }
    if (activeImageIdx >= gallery.length && gallery.length > 0) {
      setActiveImageIdx(0);
    }
  }, [selectedColor, gallery.length, activeImageIdx]);

  const activeVariant = React.useMemo(() => {
    if (variants.length === 0) return null;
    if (attributeKeys.length === 0) return variants[0] ?? null;
    return (
      variants.find((v) =>
        attributeKeys.every((k) => (v.attributes?.[k] ?? "") === (selectedAttrs[k] ?? ""))
      ) ?? null
    );
  }, [attributeKeys, selectedAttrs, variants]);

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
    : { purchasable: false, maxQuantity: 0, reason: "Selected combination is unavailable." };

  const stockStatus = activeVariant
    ? getVariantStockStatus({
        stockQuantity: activeVariant.stock_quantity,
        lowStockThreshold: product.low_stock_threshold,
        trackInventory: product.track_inventory,
        continueSellingOutOfStock: product.continue_selling_out_of_stock,
        isAvailable: activeVariant.is_available,
      })
    : "out_of_stock";

  const isComboPurchasable = (key: string, value: string): boolean => {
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

  const handleSelectAttribute = (key: string, value: string) => {
    const next = { ...selectedAttrs, [key]: value };
    const exactMatch = variants.find((v) =>
      attributeKeys.every((k) => (v.attributes?.[k] ?? "") === (next[k] ?? ""))
    );
    if (exactMatch) {
      setSelectedAttrs(next);
    } else {
      const fallback = variants.find((v) => v.attributes?.[key] === value);
      setSelectedAttrs(fallback?.attributes ?? next);
    }
    setQuantity(1);
  };

  const maxAllowedQty = Math.max(1, Math.min(50, purchasability.maxQuantity || 1));

  const handleAddToCart = async () => {
    if (!activeVariant || !purchasability.purchasable || addingRef.current) return;
    addingRef.current = true;
    setAddingToCart(true);
    try {
      await addToCart(activeVariant.id, quantity);
    } finally {
      addingRef.current = false;
      setAddingToCart(false);
    }
  };

  const handleBuyNow = () => {
    if (!activeVariant || !purchasability.purchasable || buyingNow) return;
    setBuyingNow(true);
    triggerNavigationProgress();
    router.push(`/checkout?buyNow=${encodeURIComponent(`${activeVariant.id}:${quantity}`)}`);
  };

  const saved = isWishlisted(product.id);
  const safeImageIdx = activeImageIdx < gallery.length ? activeImageIdx : 0;
  const currentImage = gallery[safeImageIdx] ?? null;
  const specEntries = Object.entries(product.specifications ?? {}).filter(
    ([k, v]) => k.trim() && String(v).trim()
  );
  const codMinAdvance = Math.max(
    0,
    Number(settings.payment_settings.cod_min_advance_amount ?? 0)
  );

  return (
    <div className="space-y-14">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Left: Image Gallery + Lightbox Trigger */}
        <div className="space-y-3.5 lg:col-span-7">
          <div className="group relative aspect-[4/5] w-full overflow-hidden rounded-2xl border border-[#C7DAFA] bg-bg-secondary shadow-floating ring-1 ring-inset ring-white/80">
            <StoreImage
              key={currentImage?.url ?? "empty"}
              src={currentImage?.url}
              alt={currentImage?.alt || product.name}
              fill
              priority
              objectPosition="top"
              sizes="(max-width: 1024px) 100vw, 56vw"
              className="spread-animate-fade object-top"
            />
            {gallery.length > 1 ? (
              <span className="spread-tabular pointer-events-none absolute bottom-3.5 left-3.5 rounded-full border border-border-subtle bg-bg-primary/90 px-2.5 py-1 text-[11px] font-medium text-ink-primary shadow-subtle backdrop-blur-sm">
                {activeImageIdx < gallery.length ? activeImageIdx + 1 : 1} / {gallery.length}
              </span>
            ) : null}
            {currentImage ? (
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label="Zoom product image"
                className="absolute bottom-3.5 right-3.5 inline-flex h-10 items-center gap-1.5 rounded-md border border-border-subtle bg-bg-primary/95 px-3 text-xs font-medium text-ink-primary shadow-card backdrop-blur-sm transition-colors hover:bg-bg-primary"
              >
                <ZoomIn className="h-4 w-4" aria-hidden="true" />
                Zoom
              </button>
            ) : null}

            {gallery.length > 1 ? (
              <>
                <button
                  type="button"
                  aria-label="Previous image"
                  onClick={() =>
                    setActiveImageIdx((i) => (i - 1 + gallery.length) % gallery.length)
                  }
                  className="absolute left-3 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border-subtle bg-bg-primary/90 text-ink-primary shadow-subtle backdrop-blur-sm transition-colors hover:bg-bg-primary"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next image"
                  onClick={() => setActiveImageIdx((i) => (i + 1) % gallery.length)}
                  className="absolute right-3 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border-subtle bg-bg-primary/90 text-ink-primary shadow-subtle backdrop-blur-sm transition-colors hover:bg-bg-primary"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            ) : null}
          </div>

          {gallery.length > 1 ? (
            <div className="grid grid-cols-5 gap-2.5 sm:grid-cols-6">
              {gallery.map((img, idx) => {
                const isActive = idx === activeImageIdx;
                return (
                  <button
                    key={img.url}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`View image ${idx + 1}`}
                    aria-current={isActive ? "true" : undefined}
                    className={cn(
                      "relative aspect-[4/5] overflow-hidden rounded-md border bg-bg-secondary transition-all duration-150",
                      isActive
                        ? "border-accent ring-2 ring-accent/20"
                        : "border-border-subtle opacity-75 hover:border-border-strong hover:opacity-100"
                    )}
                  >
                    <StoreImage
                      src={img.url}
                      alt={img.alt}
                      fill
                      objectPosition="top"
                      sizes="120px"
                    />
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* Right: Product Info, Variant Selectors, Actions */}
        <div className="lg:col-span-5">
          <div className="ffh-surface-elevated sticky top-24 space-y-6 rounded-2xl border border-[#C7DAFA] bg-white p-6 sm:p-7">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {product.brand ? (
                  <span className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
                    {product.brand}
                  </span>
                ) : null}
                {product.is_bestseller ? (
                  <Badge variant="default" size="sm">
                    Bestseller
                  </Badge>
                ) : null}
                {product.is_featured ? (
                  <Badge variant="secondary" size="sm">
                    Featured
                  </Badge>
                ) : null}
              </div>

              <h1 className="mt-2 font-display spread-balance text-2xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-3xl lg:text-[32px]">
                {product.name}
              </h1>

              <div className="mt-4 flex flex-wrap items-baseline gap-3">
                <span className="spread-tabular text-2xl font-bold text-accent">
                  {formatCurrency(sellingPrice, currency)}
                </span>
                {originalPrice ? (
                  <span className="spread-tabular text-base text-ink-secondary line-through">
                    {formatCurrency(originalPrice, currency)}
                  </span>
                ) : null}
                {discountPercent > 0 ? (
                  <Badge variant="accent" size="md">
                    Save {discountPercent}%
                  </Badge>
                ) : null}
              </div>

              {settings.tax_configuration.enabled && settings.tax_configuration.inclusive ? (
                <p className="mt-1 text-xs text-ink-secondary">
                  Inclusive of all taxes ({settings.tax_configuration.label || "GST"}).
                </p>
              ) : null}

              {product.short_description ? (
                <p className="mt-4 text-sm leading-relaxed text-ink-secondary">
                  {product.short_description}
                </p>
              ) : null}
            </div>

            {/* Dynamic Variant Selectors */}
            {attributeKeys.length > 0 ? (
              <div className="space-y-4 border-t border-border-subtle pt-5">
                {attributeKeys.map((key) => {
                  const values = getValuesForAttribute(variants, key);
                  const isSizeAttr = key.trim().toLowerCase() === "size";
                  return (
                    <div key={key} className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold uppercase tracking-[0.05em] text-ink-primary">
                          {key}:{" "}
                          <span className="font-normal normal-case tracking-normal text-ink-secondary">
                            {selectedAttrs[key] ?? "Select"}
                          </span>
                        </span>
                        {isSizeAttr && product.size_guide ? (
                          <button
                            type="button"
                            onClick={() => setSizeGuideOpen(true)}
                            className="inline-flex items-center gap-1 font-medium text-accent hover:text-accent-hover"
                          >
                            <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
                            Size Guide
                          </button>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {values.map((val) => {
                          const isSelected = selectedAttrs[key] === val;
                          const available = isComboPurchasable(key, val);
                          const isColorAttr = isColorAttributeKey(key);
                          const linkedThumb = isColorAttr
                            ? colorThumbnailMap.get(normalizeColorKey(val) ?? "") ?? null
                            : null;
                          const swatchHex = isColorAttr ? resolveColorSwatchHex(val) : null;

                          return (
                            <button
                              key={val}
                              type="button"
                              onClick={() => handleSelectAttribute(key, val)}
                              className={cn(
                                "inline-flex min-w-[46px] items-center justify-center gap-2 rounded-md border text-sm font-medium transition-colors",
                                linkedThumb ? "py-1.5 pl-1.5 pr-3" : "px-3.5 py-2",
                                isSelected
                                  ? "border-accent bg-accent text-white shadow-subtle"
                                  : available
                                    ? "border-border-subtle bg-bg-primary text-ink-primary hover:border-accent/50 hover:text-accent"
                                    : "border-border-subtle bg-bg-secondary text-ink-secondary/60 line-through"
                              )}
                            >
                              {linkedThumb ? (
                                <span className="relative h-7 w-6 shrink-0 overflow-hidden rounded-[4px] border border-black/15 bg-bg-secondary">
                                  <StoreImage
                                    src={linkedThumb}
                                    alt={`${val} colour preview`}
                                    fill
                                    objectPosition="top"
                                    sizes="32px"
                                  />
                                </span>
                              ) : swatchHex ? (
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    "h-3.5 w-3.5 shrink-0 rounded-full border",
                                    isSelected ? "border-white/70" : "border-black/20"
                                  )}
                                  style={{ backgroundColor: swatchHex }}
                                />
                              ) : isSelected ? (
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : null}
                              <span>{val}</span>
                              {isSelected && (linkedThumb || swatchHex) ? (
                                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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

            {/* Standalone Size Guide button if product has size guide without a "Size" attribute */}
            {product.size_guide &&
            !attributeKeys.some((k) => k.trim().toLowerCase() === "size") ? (
              <div>
                <button
                  type="button"
                  onClick={() => setSizeGuideOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:text-accent-hover"
                >
                  <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
                  View Size Guide
                </button>
              </div>
            ) : null}

            {/* Stock Status + Quantity */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border-subtle pt-5">
              <div className="space-y-1">
                {stockStatus === "in_stock" ? (
                  <Badge variant="success" dot>
                    In stock
                  </Badge>
                ) : stockStatus === "low_stock" ? (
                  <Badge variant="warning" dot>
                    Low stock — only {activeVariant?.stock_quantity} left
                  </Badge>
                ) : (
                  <Badge variant="error" dot>
                    Out of stock
                  </Badge>
                )}
                {activeVariant?.sku ? (
                  <p className="text-[11.5px] text-ink-secondary">
                    SKU: {activeVariant.sku}
                  </p>
                ) : null}
              </div>

              <div className="inline-flex items-center rounded-md border border-border-subtle bg-bg-primary">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="inline-flex h-10 w-10 items-center justify-center text-ink-primary transition-colors hover:bg-bg-secondary disabled:opacity-40"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="spread-tabular w-11 text-center text-sm font-semibold">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={!purchasability.purchasable || quantity >= maxAllowedQty}
                  onClick={() => setQuantity((q) => Math.min(maxAllowedQty, q + 1))}
                  className="inline-flex h-10 w-10 items-center justify-center text-ink-primary transition-colors hover:bg-bg-secondary disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Primary Actions */}
            <div className="space-y-2.5">
              <div className="flex w-full items-center gap-2.5">
                <Button
                  size="lg"
                  loading={addingToCart}
                  disabled={!purchasability.purchasable}
                  leftIcon={<ShoppingBag className="h-4 w-4" />}
                  onClick={handleAddToCart}
                  className="min-w-0 flex-1 shrink"
                >
                  {purchasability.purchasable
                    ? "Add to Cart"
                    : purchasability.reason ?? "Out of Stock"}
                </Button>

                <Button
                  variant="outline"
                  size="lg"
                  aria-label={saved ? "Remove from wishlist" : "Add to wishlist"}
                  aria-pressed={saved}
                  onClick={() => void toggleWishlist(product.id, product.name)}
                  className={cn(
                    "shrink-0 px-3.5",
                    saved && "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] hover:bg-[#FEE2E2]"
                  )}
                >
                  <Heart className={cn("h-4 w-4", saved && "fill-current")} />
                </Button>
              </div>

              <Button
                variant="secondary"
                size="lg"
                fullWidth
                loading={buyingNow}
                disabled={!purchasability.purchasable || buyingNow}
                leftIcon={<Zap className="h-4 w-4" />}
                onClick={handleBuyNow}
              >
                {buyingNow ? "Opening Checkout..." : "Buy Now"}
              </Button>
            </div>

            {/* Delivery & Trust Summary */}
            <div className="space-y-2.5 rounded-xl border border-border-subtle bg-gradient-to-br from-bg-secondary/90 to-accent-soft/45 p-4 text-xs text-ink-secondary shadow-subtle">
              <div className="flex items-center gap-2.5 text-ink-primary">
                <Truck className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <span>
                  {settings.free_shipping_threshold > 0
                    ? `Free shipping on orders above ${formatCurrency(
                        settings.free_shipping_threshold,
                        currency
                      )}`
                    : `Standard shipping: ${formatCurrency(settings.shipping_charge, currency)}`}
                </span>
              </div>
              {settings.expected_delivery_text ? (
                <p className="pl-6">
                  Estimated delivery: {settings.expected_delivery_text}
                </p>
              ) : null}
              {settings.payment_settings.cod_enabled && codMinAdvance > 0 ? (
                <div className="flex items-center gap-2.5 text-ink-primary">
                  <Wallet className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                  <span>
                    Cash on Delivery available with minimum{" "}
                    <strong className="font-semibold text-accent">
                      {formatCurrency(codMinAdvance, currency)}
                    </strong>{" "}
                    upfront online advance
                  </span>
                </div>
              ) : null}
              <div className="flex items-center gap-2.5 text-ink-primary">
                <ShieldCheck className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <span>Genuine Famous Fashion Hub quality with transparent return support</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Product Information Tabs */}
      <div className="border-t border-border-subtle pt-10">
        <Tabs defaultValue="description">
          <TabsList>
            <TabsTrigger value="description">Description</TabsTrigger>
            {specEntries.length > 0 ? (
              <TabsTrigger value="specifications">Specifications</TabsTrigger>
            ) : null}
            {product.materials ? (
              <TabsTrigger value="materials">Materials</TabsTrigger>
            ) : null}
            <TabsTrigger value="shipping">Shipping &amp; Returns</TabsTrigger>
          </TabsList>

          <TabsContent value="description" className="pt-2">
            <div className="max-w-3xl space-y-4 text-sm leading-7 text-ink-secondary whitespace-pre-line">
              {product.description || product.short_description || "No detailed description provided yet."}
            </div>
          </TabsContent>

          {specEntries.length > 0 ? (
            <TabsContent value="specifications" className="pt-2">
              <div className="max-w-2xl">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Attribute</TableHead>
                      <TableHead>Detail</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {specEntries.map(([key, value]) => (
                      <TableRow key={key}>
                        <TableCell className="font-medium text-ink-primary">{key}</TableCell>
                        <TableCell className="text-ink-secondary">{value}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>
          ) : null}

          {product.materials ? (
            <TabsContent value="materials" className="pt-2">
              <div className="max-w-3xl text-sm leading-7 text-ink-secondary whitespace-pre-line">
                {product.materials}
              </div>
            </TabsContent>
          ) : null}

          <TabsContent value="shipping" className="pt-2">
            <div className="grid max-w-4xl grid-cols-1 gap-6 md:grid-cols-2">
              <div className="rounded-lg border border-border-subtle p-5">
                <h3 className="text-sm font-semibold text-ink-primary">Shipping Policy</h3>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-secondary">
                  {settings.shipping_policy ||
                    `Orders ship across ${settings.country}. Standard delivery charge is ${formatCurrency(
                      settings.shipping_charge,
                      currency
                    )}${
                      settings.free_shipping_threshold > 0
                        ? ` (free on orders above ${formatCurrency(
                            settings.free_shipping_threshold,
                            currency
                          )})`
                        : ""
                    }.`}
                </p>
              </div>
              <div className="rounded-lg border border-border-subtle p-5">
                <h3 className="text-sm font-semibold text-ink-primary">
                  Returns &amp; Cancellations
                </h3>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-secondary">
                  {settings.return_policy ||
                    settings.cancellation_policy ||
                    "Orders may be cancelled directly from your account while pending or confirmed. Please contact support for return assistance."}
                </p>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* Image Zoom Lightbox */}
      <Dialog
        open={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        size="xl"
        title={product.name}
      >
        <div className="space-y-4">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-bg-secondary">
            <StoreImage
              src={currentImage?.url}
              alt={currentImage?.alt || product.name}
              fill
              sizes="90vw"
              className="object-contain"
            />
          </div>
          {gallery.length > 1 ? (
            <div className="flex items-center justify-center gap-3">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<ChevronLeft className="h-4 w-4" />}
                onClick={() =>
                  setActiveImageIdx((i) => (i - 1 + gallery.length) % gallery.length)
                }
              >
                Previous
              </Button>
              <span className="spread-tabular text-xs text-ink-secondary">
                {activeImageIdx < gallery.length ? activeImageIdx + 1 : 1} / {gallery.length}
              </span>
              <Button
                variant="outline"
                size="sm"
                rightIcon={<ChevronRight className="h-4 w-4" />}
                onClick={() => setActiveImageIdx((i) => (i + 1) % gallery.length)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </div>
      </Dialog>

      {/* Interactive Size Guide Modal */}
      {product.size_guide ? (
        <Dialog
          open={sizeGuideOpen}
          onClose={() => setSizeGuideOpen(false)}
          size="md"
          title="Size Guide"
          description={`Measurements shown in ${product.size_guide.unit}.`}
        >
          <Table>
            <TableHeader>
              <TableRow>
                {product.size_guide.headers.map((header, idx) => (
                  <TableHead key={idx}>{header}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {product.size_guide.rows.map((row, rowIdx) => (
                <TableRow key={rowIdx}>
                  {row.map((cell, cellIdx) => (
                    <TableCell
                      key={cellIdx}
                      className={cellIdx === 0 ? "font-semibold text-ink-primary" : undefined}
                    >
                      {cell}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Dialog>
      ) : null}
      {/* Sticky Mobile Bottom Add-to-Cart Bar */}
      <div
        aria-label="Quick purchase bar"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-bg-primary/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-elevated backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              <span className="spread-tabular text-base font-semibold text-ink-primary">
                {formatCurrency(sellingPrice, currency)}
              </span>
              {originalPrice ? (
                <span className="spread-tabular text-xs text-ink-muted line-through">
                  {formatCurrency(originalPrice, currency)}
                </span>
              ) : null}
            </div>
            <p className="truncate text-[11px] text-ink-secondary">
              {activeVariant && attributeKeys.length > 0
                ? attributeKeys
                    .map((k) => selectedAttrs[k])
                    .filter(Boolean)
                    .join(" · ")
                : stockStatus === "out_of_stock"
                  ? "Out of stock"
                  : "In stock"}
            </p>
          </div>
          <Button
            size="lg"
            loading={addingToCart}
            disabled={!purchasability.purchasable}
            leftIcon={<ShoppingBag className="h-4 w-4" />}
            onClick={handleAddToCart}
            className="min-w-[160px] shrink-0"
          >
            {purchasability.purchasable ? "Add to Cart" : "Out of Stock"}
          </Button>
        </div>
      </div>
    </div>
  );
}
