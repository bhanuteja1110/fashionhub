"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
} from "lucide-react";
import { calculateOrderTotals, formatCurrency } from "@spread/shared/domain";
import type { StoreSettings } from "@spread/shared/types";
import {
  Alert,
  Button,
  buttonVariants,
  ConfirmDialog,
  EmptyState,
  Skeleton,
} from "@spread/ui";
import { useCartWishlist } from "./cart-wishlist-provider";
import { triggerNavigationProgress } from "./navigation-progress";
import { StoreImage } from "./store-image";

export function CartPageClient({ settings }: { settings: StoreSettings }) {
  const router = useRouter();
  const {
    items,
    isAuthenticated,
    isLoadingCart,
    refreshCart,
    updateCartQuantity,
    removeFromCart,
  } = useCartWishlist();

  const [busyVariants, setBusyVariants] = React.useState<Record<string, boolean>>({});
  const [confirmRemoveId, setConfirmRemoveId] = React.useState<string | null>(null);
  const [navigatingCheckout, setNavigatingCheckout] = React.useState(false);

  // Always re-sync live prices, stock, and availability whenever user opens /cart
  React.useEffect(() => {
    void refreshCart();
  }, [refreshCart]);

  const currency = settings.currency || "INR";

  const totals = React.useMemo(
    () =>
      calculateOrderTotals({
        items: items.map((item) => ({
          unitPrice: item.unit_price,
          quantity: item.quantity,
          requiresShipping: item.requires_shipping,
        })),
        shippingCharge: settings.shipping_charge,
        freeShippingThreshold: settings.free_shipping_threshold,
        taxConfig: settings.tax_configuration,
      }),
    [items, settings]
  );

  const hasUnavailableItems = items.some(
    (item) =>
      !item.is_available ||
      (item.track_inventory &&
        !item.continue_selling_out_of_stock &&
        (item.stock_quantity <= 0 || item.quantity > item.stock_quantity))
  );

  const handleQtyChange = async (variantId: string, nextQty: number) => {
    if (busyVariants[variantId]) return;
    setBusyVariants((prev) => ({ ...prev, [variantId]: true }));
    try {
      await updateCartQuantity(variantId, nextQty);
    } finally {
      setBusyVariants((prev) => {
        const next = { ...prev };
        delete next[variantId];
        return next;
      });
    }
  };

  const handleConfirmRemove = async () => {
    if (!confirmRemoveId || busyVariants[confirmRemoveId]) return;
    const targetId = confirmRemoveId;
    setBusyVariants((prev) => ({ ...prev, [targetId]: true }));
    try {
      await removeFromCart(targetId);
    } finally {
      setBusyVariants((prev) => {
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
      setConfirmRemoveId(null);
    }
  };

  const handleProceedToCheckout = () => {
    if (navigatingCheckout || hasUnavailableItems || items.length === 0) return;
    setNavigatingCheckout(true);
    triggerNavigationProgress();
    router.push(isAuthenticated ? "/checkout" : "/login?next=/checkout");
  };

  if (isLoadingCart && items.length === 0) {
    return (
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <Skeleton className="h-16 w-full rounded-xl" />
          <div className="space-y-3 rounded-2xl border border-border-subtle bg-bg-primary p-5">
            {Array.from({ length: 2 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-4 py-2">
                <Skeleton className="aspect-[4/5] w-20 rounded-md sm:w-24" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3.5 w-32" />
                  <Skeleton className="h-4 w-20" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="lg:col-span-4">
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!isLoadingCart && items.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingBag className="h-6 w-6" />}
        title="Your cart is empty"
        description="Explore our latest apparel, accessories, and everyday essentials to add items to your cart."
        action={
          <Link href="/shop" className={buttonVariants({ variant: "primary", size: "md" })}>
            Continue Shopping
          </Link>
        }
      />
    );
  }

  const freeShippingProgress =
    settings.free_shipping_threshold > 0
      ? Math.min(100, Math.round((totals.subtotal / settings.free_shipping_threshold) * 100))
      : 100;
  const codMinAdvance = Math.max(
    0,
    Number(settings.payment_settings.cod_min_advance_amount ?? 0)
  );

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      {/* Cart Items */}
      <div className="space-y-4 lg:col-span-8">
        {settings.free_shipping_threshold > 0 ? (
          <div className="ffh-surface-elevated rounded-xl border border-[#C7DAFA] bg-gradient-to-r from-[#F4F8FF] via-white to-[#EEF4FF] p-4">
            <div className="flex items-center gap-2.5 text-sm">
              <Truck className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              {totals.qualifiesForFreeShipping ? (
                <p className="font-medium text-ink-primary">
                  Your order qualifies for complimentary free shipping.
                </p>
              ) : (
                <p className="text-ink-primary">
                  Add{" "}
                  <span className="spread-tabular font-semibold">
                    {formatCurrency(totals.amountUntilFreeShipping, currency)}
                  </span>{" "}
                  more to unlock free shipping.
                </p>
              )}
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E5EB]">
              <div
                className="h-full rounded-full bg-accent transition-all duration-300"
                style={{ width: `${freeShippingProgress}%` }}
              />
            </div>
          </div>
        ) : null}

        {hasUnavailableItems ? (
          <Alert
            variant="warning"
            title="Review item availability"
            description="One or more items in your cart exceed current live stock or are unavailable. Adjust quantities before checkout."
          />
        ) : null}

        <div className="ffh-surface-elevated divide-y divide-border-subtle rounded-2xl border border-border-subtle bg-bg-primary">
          {items.map((item) => {
            const maxQty =
              item.track_inventory && !item.continue_selling_out_of_stock
                ? Math.min(50, Math.max(0, item.stock_quantity))
                : 50;
            const isOverStock =
              item.track_inventory &&
              !item.continue_selling_out_of_stock &&
              item.quantity > item.stock_quantity;
            const isOutOfStock =
              !item.is_available ||
              (item.track_inventory &&
                !item.continue_selling_out_of_stock &&
                item.stock_quantity <= 0);
            const attrPairs = Object.entries(item.attributes ?? {});
            const isBusy = Boolean(busyVariants[item.variant_id]);

            return (
              <div
                key={item.variant_id}
                className="flex flex-row items-start gap-3.5 p-4 sm:items-center sm:gap-4 sm:p-5"
              >
                <Link
                  href={`/product/${item.product_slug}`}
                  className="relative aspect-[4/5] w-20 shrink-0 overflow-hidden rounded-md border border-border-subtle bg-bg-secondary sm:w-24"
                >
                  <StoreImage
                    src={item.image_url}
                    alt={item.product_name}
                    fill
                    objectPosition="top"
                    sizes="(max-width: 640px) 80px, 96px"
                  />
                </Link>

                <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    {item.brand ? (
                      <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-secondary">
                        {item.brand}
                      </p>
                    ) : null}
                    <Link
                      href={`/product/${item.product_slug}`}
                      className="line-clamp-2 text-sm font-semibold leading-snug text-ink-primary transition-colors hover:text-accent sm:truncate"
                    >
                      {item.product_name}
                    </Link>
                    <p className="truncate text-xs text-ink-secondary">
                      {attrPairs.length > 0
                        ? attrPairs.map(([k, v]) => `${k}: ${v}`).join(" · ")
                        : item.variant_title}
                    </p>
                    <div className="flex items-baseline gap-2 pt-0.5">
                      <span className="spread-tabular text-sm font-semibold text-ink-primary">
                        {formatCurrency(item.unit_price, currency)}
                      </span>
                      {item.original_price ? (
                        <span className="spread-tabular text-xs text-ink-muted line-through">
                          {formatCurrency(item.original_price, currency)}
                        </span>
                      ) : null}
                    </div>
                    {isOutOfStock ? (
                      <p className="text-xs font-medium text-status-error">
                        Currently out of stock
                      </p>
                    ) : isOverStock ? (
                      <p className="text-xs font-medium text-status-warning">
                        Only {item.stock_quantity} left in stock
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                    <div className="inline-flex items-center rounded-md border border-border-subtle bg-bg-primary">
                      <button
                        type="button"
                        aria-label={`Decrease quantity for ${item.product_name}`}
                        disabled={isBusy || item.quantity <= 1}
                        onClick={() => void handleQtyChange(item.variant_id, item.quantity - 1)}
                        className="inline-flex h-9 w-9 items-center justify-center text-ink-primary transition-colors hover:bg-bg-secondary disabled:opacity-40 sm:h-8 sm:w-8"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="spread-tabular inline-flex w-8 items-center justify-center text-center text-sm font-medium sm:w-9">
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                        ) : (
                          item.quantity
                        )}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase quantity for ${item.product_name}`}
                        disabled={isBusy || isOutOfStock || item.quantity >= maxQty}
                        onClick={() => void handleQtyChange(item.variant_id, item.quantity + 1)}
                        className="inline-flex h-9 w-9 items-center justify-center text-ink-primary transition-colors hover:bg-bg-secondary disabled:opacity-40 sm:h-8 sm:w-8"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3">
                      <span className="spread-tabular text-sm font-semibold text-ink-primary">
                        {formatCurrency(item.unit_price * item.quantity, currency)}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${item.product_name} from cart`}
                        disabled={isBusy}
                        onClick={() => setConfirmRemoveId(item.variant_id)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-[#FEF2F2] hover:text-status-error sm:h-8 sm:w-8"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div>
          <Link
            href="/shop"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-secondary hover:text-ink-primary"
          >
            Continue Shopping
          </Link>
        </div>
      </div>

      {/* Order Summary */}
      <div className="lg:col-span-4">
        <div className="sticky top-24 rounded-2xl border border-[#C7DAFA] bg-bg-primary p-6 shadow-floating ring-1 ring-inset ring-white/80">
          <h2 className="font-display text-base font-semibold tracking-[-0.015em] text-ink-primary">
            Order Summary
          </h2>

          <dl className="mt-5 space-y-3 border-b border-border-subtle pb-5 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-ink-secondary">Subtotal</dt>
              <dd className="spread-tabular font-medium text-ink-primary">
                {formatCurrency(totals.subtotal, currency)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-ink-secondary">Estimated Shipping</dt>
              <dd className="spread-tabular font-medium text-ink-primary">
                {totals.shippingCharge === 0
                  ? "Free"
                  : formatCurrency(totals.shippingCharge, currency)}
              </dd>
            </div>
            {settings.tax_configuration.enabled && totals.taxAmount > 0 ? (
              <div className="flex items-center justify-between">
                <dt className="text-ink-secondary">
                  {settings.tax_configuration.label || "Tax"}
                  {settings.tax_configuration.inclusive ? " (included)" : ""}
                </dt>
                <dd className="spread-tabular font-medium text-ink-primary">
                  {formatCurrency(totals.taxAmount, currency)}
                </dd>
              </div>
            ) : null}
          </dl>

          <div className="mt-4 flex items-center justify-between">
            <span className="text-base font-semibold text-ink-primary">Total</span>
            <span className="spread-tabular text-lg font-semibold text-ink-primary">
              {formatCurrency(totals.totalAmount, currency)}
            </span>
          </div>

          <p className="mt-1 text-xs text-ink-secondary">
            Coupons and exact delivery totals are confirmed at checkout.
          </p>

          {settings.payment_settings.cod_enabled && codMinAdvance > 0 ? (
            <div className="mt-4 rounded-xl border border-accent/20 bg-accent-soft/60 px-3.5 py-2.5 text-xs text-ink-primary">
              <span className="font-semibold text-accent">Partial COD Available:</span>{" "}
              Pay minimum{" "}
              <strong className="spread-tabular">
                {formatCurrency(Math.min(totals.totalAmount, codMinAdvance), currency)}
              </strong>{" "}
              upfront online &amp; balance on delivery.
            </div>
          ) : null}

          <div className="mt-6 space-y-2.5">
            <Button
              size="lg"
              fullWidth
              loading={navigatingCheckout}
              disabled={hasUnavailableItems || items.length === 0 || navigatingCheckout}
              rightIcon={<ArrowRight className="h-4 w-4" />}
              onClick={handleProceedToCheckout}
            >
              {navigatingCheckout ? "Opening Checkout..." : "Proceed to Checkout"}
            </Button>

            {!isAuthenticated ? (
              <p className="text-center text-xs text-ink-secondary">
                You will be asked to sign in; your cart items will sync automatically.
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmRemoveId)}
        onClose={() => {
          if (confirmRemoveId && busyVariants[confirmRemoveId]) return;
          setConfirmRemoveId(null);
        }}
        onConfirm={handleConfirmRemove}
        tone="danger"
        title="Remove item from cart?"
        description="This item will be removed from your shopping cart."
        confirmLabel="Remove"
        loading={Boolean(confirmRemoveId && busyVariants[confirmRemoveId])}
      />

      {/* Sticky Mobile Checkout Summary Bar */}
      {items.length > 0 ? (
        <div
          aria-label="Mobile checkout summary"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-bg-primary/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-elevated backdrop-blur-md lg:hidden"
        >
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-ink-secondary">
                Total ({items.reduce((sum, item) => sum + item.quantity, 0)}{" "}
                {items.reduce((sum, item) => sum + item.quantity, 0) === 1 ? "item" : "items"})
              </p>
              <p className="spread-tabular text-base font-semibold text-ink-primary">
                {formatCurrency(totals.totalAmount, currency)}
              </p>
            </div>
            <Button
              size="lg"
              loading={navigatingCheckout}
              disabled={hasUnavailableItems || items.length === 0 || navigatingCheckout}
              rightIcon={<ArrowRight className="h-4 w-4" />}
              onClick={handleProceedToCheckout}
              className="min-w-[168px] shrink-0"
            >
              {navigatingCheckout ? "Loading..." : "Checkout"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
