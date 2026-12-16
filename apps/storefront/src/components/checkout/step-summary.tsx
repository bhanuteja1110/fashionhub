"use client";

import * as React from "react";
import {
  ArrowLeft,
  Check,
  CreditCard,
  Lock,
  MapPin,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Tag,
  Truck,
  User,
} from "lucide-react";
import {
  formatCurrency,
  type CodAdvanceSplit,
  type OrderPricingBreakdown,
  type PaymentMethod,
  type StoreSettings,
} from "@spread/shared";
import { Alert, Button, Input } from "@spread/ui";
import type { HydratedCartItem } from "@/lib/types";
import { StoreImage } from "../store-image";
import {
  getItemAvailabilityIssue,
  type CheckoutContactValues,
  type CheckoutStep,
  type PaymentStage,
} from "./checkout-types";

export interface ResolvedAddressSummary {
  address_line_1: string;
  address_line_2?: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
}

export interface StepSummaryProps {
  contact: CheckoutContactValues;
  deliverySummary: ResolvedAddressSummary;
  paymentMethod: PaymentMethod;
  codSplit: CodAdvanceSplit;
  codSelectable: boolean;
  notes: string;
  items: HydratedCartItem[];
  canAdjustQuantities: boolean;
  hasUnavailableItems: boolean;
  settings: StoreSettings;
  totals: OrderPricingBreakdown;
  currency: string;
  couponInput: string;
  appliedCoupon: { code: string; discountAmount: number } | null;
  couponError: string | null;
  validatingCoupon: boolean;
  paymentStage: PaymentStage;
  submitting: boolean;
  savingAddress: boolean;
  noPaymentMethodsAvailable: boolean;
  codRequiresMissingGateway: boolean;
  checkoutError: string | null;
  uncertainOrder: { orderId: string; orderNumber: string } | null;
  checkingPaymentStatus: boolean;
  errorAnchorRef: React.RefObject<HTMLDivElement | null>;
  payActionRef: React.RefObject<HTMLDivElement | null>;
  onEditStep: (step: CheckoutStep) => void;
  onQuantityChange: (variantId: string, delta: number) => void;
  onChangeCouponInput: (value: string) => void;
  onApplyCoupon: (e: React.FormEvent<HTMLFormElement>) => void;
  onRemoveCoupon: () => void;
  onCheckPaymentStatus: () => void;
  onBack: () => void;
  onPayNow: () => void;
}

export function StepSummary({
  contact,
  deliverySummary,
  paymentMethod,
  codSplit,
  codSelectable,
  notes,
  items,
  canAdjustQuantities,
  hasUnavailableItems,
  settings,
  totals,
  currency,
  couponInput,
  appliedCoupon,
  couponError,
  validatingCoupon,
  paymentStage,
  submitting,
  savingAddress,
  noPaymentMethodsAvailable,
  codRequiresMissingGateway,
  checkoutError,
  uncertainOrder,
  checkingPaymentStatus,
  errorAnchorRef,
  payActionRef,
  onEditStep,
  onQuantityChange,
  onChangeCouponInput,
  onApplyCoupon,
  onRemoveCoupon,
  onCheckPaymentStatus,
  onBack,
  onPayNow,
}: StepSummaryProps) {
  const isPartialCod = paymentMethod === "cod" && codSplit.requiresOnlineAdvance;
  const requiresGatewayPayment =
    totals.totalAmount > 0 &&
    (paymentMethod === "razorpay" || isPartialCod);
  const payableAmountNow = isPartialCod
    ? codSplit.advanceAmount
    : totals.totalAmount;

  const ctaLabel = (() => {
    if (savingAddress) return "Saving Address...";
    if (paymentStage === "processing") return "Processing...";
    if (paymentStage === "opening_gateway") return "Opening Secure Payment...";
    if (paymentStage === "awaiting_gateway") return "Complete Payment in Razorpay...";
    if (paymentStage === "verifying") return "Verifying Payment...";
    if (totals.totalAmount <= 0) {
      return `Place Order · ${formatCurrency(0, currency)}`;
    }
    if (paymentMethod === "cod" && !isPartialCod) {
      return `Place Order · ${formatCurrency(totals.totalAmount, currency)}`;
    }
    return `Pay ${formatCurrency(payableAmountNow, currency)}`;
  })();

  const ctaDisabled =
    submitting ||
    hasUnavailableItems ||
    noPaymentMethodsAvailable ||
    codRequiresMissingGateway ||
    (paymentMethod === "cod" && codSplit.requiresOnlineAdvance && !codSplit.isValid);

  return (
    <>
      <div className="grid grid-cols-1 gap-6 pb-28 lg:grid-cols-12 lg:gap-7 lg:pb-0">
      {/* Left column: Review Contact, Delivery, Payment & Items */}
      <div className="space-y-4 lg:col-span-7">
        {/* Review Details Card */}
        <section
          aria-labelledby="checkout-review-details-heading"
          className="rounded-xl border border-border-subtle bg-bg-primary p-5 sm:p-6"
        >
          <h2
            id="checkout-review-details-heading"
            className="font-display text-lg font-semibold tracking-[-0.02em] text-ink-primary sm:text-xl"
          >
            Review Order Details
          </h2>

          <div className="mt-4 divide-y divide-border-subtle">
            {/* Contact Summary */}
            <div className="flex items-start justify-between gap-3 py-3.5 first:pt-0">
              <div className="flex items-start gap-3">
                <User className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <div className="space-y-0.5 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Contact Details
                  </p>
                  <p className="font-semibold text-ink-primary">{contact.full_name}</p>
                  <p className="text-xs text-ink-secondary">{contact.phone}</p>
                  <p className="text-xs text-ink-secondary">{contact.email}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                aria-label="Edit contact details"
                onClick={() => onEditStep(1)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border-subtle px-2.5 py-1.5 text-xs font-semibold text-accent transition-colors hover:border-accent/40 hover:bg-accent-soft disabled:opacity-40"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
                Edit
              </button>
            </div>

            {/* Delivery Summary */}
            <div className="flex items-start justify-between gap-3 py-3.5">
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <div className="space-y-0.5 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Delivery Address
                  </p>
                  <p className="font-medium text-ink-primary">
                    {deliverySummary.address_line_1}
                  </p>
                  {deliverySummary.address_line_2 ? (
                    <p className="text-xs text-ink-secondary">
                      {deliverySummary.address_line_2}
                    </p>
                  ) : null}
                  <p className="text-xs text-ink-secondary">
                    {deliverySummary.city}, {deliverySummary.state} &ndash;{" "}
                    {deliverySummary.postal_code}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {deliverySummary.country || "India"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                aria-label="Edit delivery address"
                onClick={() => onEditStep(2)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border-subtle px-2.5 py-1.5 text-xs font-semibold text-accent transition-colors hover:border-accent/40 hover:bg-accent-soft disabled:opacity-40"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
                Edit
              </button>
            </div>

            {/* Payment Method Summary */}
            <div className="flex items-start justify-between gap-3 py-3.5 last:pb-0">
              <div className="flex items-start gap-3">
                <CreditCard
                  className="mt-0.5 h-4 w-4 shrink-0 text-accent"
                  aria-hidden="true"
                />
                <div className="space-y-0.5 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Payment Method
                  </p>
                  <p className="font-medium text-ink-primary">
                    {paymentMethod === "razorpay"
                      ? "Online Payment (Razorpay)"
                      : isPartialCod
                        ? "Cash on Delivery (Partial Advance)"
                        : "Cash on Delivery (COD)"}
                  </p>
                  {isPartialCod ? (
                    <p className="text-xs text-ink-secondary">
                      Pay {formatCurrency(codSplit.advanceAmount, currency)} now online ·{" "}
                      {formatCurrency(codSplit.balanceOnDelivery, currency)} on delivery
                    </p>
                  ) : paymentMethod === "razorpay" ? (
                    <p className="text-xs text-ink-secondary">
                      UPI, Cards, NetBanking &amp; Wallets
                    </p>
                  ) : (
                    <p className="text-xs text-ink-secondary">
                      Pay by cash or UPI on delivery
                    </p>
                  )}
                  {notes.trim() ? (
                    <p className="pt-1 text-xs italic text-ink-muted">
                      Note: &ldquo;{notes.trim()}&rdquo;
                    </p>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                aria-label="Edit payment method"
                onClick={() => onEditStep(3)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border-subtle px-2.5 py-1.5 text-xs font-semibold text-accent transition-colors hover:border-accent/40 hover:bg-accent-soft disabled:opacity-40"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
                Edit
              </button>
            </div>
          </div>
        </section>

        {/* Order Items Card */}
        <section
          aria-labelledby="checkout-review-items-heading"
          className="rounded-xl border border-border-subtle bg-bg-primary p-5 sm:p-6"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-border-subtle">
            <h3
              id="checkout-review-items-heading"
              className="font-display text-base font-semibold text-ink-primary sm:text-lg"
            >
              Order Items ({items.reduce((sum, i) => sum + i.quantity, 0)})
            </h3>
          </div>

          <ul className="divide-y divide-border-subtle">
            {items.map((item) => {
              const issue = getItemAvailabilityIssue(item);
              const maxQty =
                item.track_inventory && !item.continue_selling_out_of_stock
                  ? Math.min(50, Math.max(1, item.stock_quantity))
                  : 50;

              return (
                <li key={item.variant_id} className="flex items-start gap-3.5 py-4 first:pt-3 last:pb-1">
                  <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-md border border-border-subtle bg-bg-secondary">
                    <StoreImage
                      src={item.image_url}
                      alt={item.product_name}
                      fill
                      objectPosition="top"
                      sizes="64px"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug text-ink-primary">
                      {item.product_name}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-secondary">
                      {item.variant_title}
                    </p>

                    {canAdjustQuantities ? (
                      <div className="mt-2 inline-flex items-center rounded-md border border-border-subtle bg-bg-primary">
                        <button
                          type="button"
                          aria-label={`Decrease quantity of ${item.product_name}`}
                          disabled={item.quantity <= 1 || submitting}
                          onClick={() => onQuantityChange(item.variant_id, -1)}
                          className="inline-flex h-7 w-7 items-center justify-center text-ink-primary transition-colors hover:bg-bg-secondary disabled:opacity-40"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="spread-tabular w-7 text-center text-xs font-semibold text-ink-primary">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase quantity of ${item.product_name}`}
                          disabled={submitting || item.quantity >= maxQty}
                          onClick={() => onQuantityChange(item.variant_id, 1)}
                          className="inline-flex h-7 w-7 items-center justify-center text-ink-primary transition-colors hover:bg-bg-secondary disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <p className="mt-1 text-xs font-medium text-ink-secondary">
                        Qty: {item.quantity}
                      </p>
                    )}

                    {issue ? (
                      <p className="mt-1 text-xs font-medium text-status-error">
                        {issue}
                      </p>
                    ) : null}
                  </div>
                  <div className="text-right">
                    <p className="spread-tabular text-sm font-semibold text-ink-primary">
                      {formatCurrency(item.unit_price * item.quantity, currency)}
                    </p>
                    {item.quantity > 1 ? (
                      <p className="spread-tabular mt-0.5 text-[11px] text-ink-muted">
                        {formatCurrency(item.unit_price, currency)} each
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* Right column: Coupon, Price Breakdown, Payment CTA */}
      <div className="lg:col-span-5">
        <div className="space-y-4 rounded-xl border border-border-subtle bg-bg-primary p-5 sm:p-6 lg:sticky lg:top-24">
          <h3 className="font-display text-lg font-semibold tracking-[-0.02em] text-ink-primary">
            Price Details
          </h3>

          {/* Coupon Form */}
          <div>
            {appliedCoupon ? (
              <div className="flex items-center justify-between rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-[#14532D]">
                  <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="font-semibold">{appliedCoupon.code}</span>
                  <span>
                    (&minus;{formatCurrency(appliedCoupon.discountAmount, currency)})
                  </span>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onRemoveCoupon}
                  className="font-semibold text-[#15803D] hover:underline disabled:opacity-50"
                >
                  Remove
                </button>
              </div>
            ) : (
              <form onSubmit={onApplyCoupon} className="space-y-1.5">
                <div className="flex gap-2">
                  <Input
                    value={couponInput}
                    onChange={(e) => onChangeCouponInput(e.target.value.toUpperCase())}
                    placeholder="Coupon code"
                    aria-label="Coupon code"
                    inputSize="md"
                    disabled={submitting}
                    error={Boolean(couponError)}
                  />
                  <Button
                    type="submit"
                    variant="outline"
                    size="md"
                    loading={validatingCoupon}
                    disabled={!couponInput.trim() || submitting}
                  >
                    Apply
                  </Button>
                </div>
                {couponError ? (
                  <p role="alert" className="text-xs text-status-error">
                    {couponError}
                  </p>
                ) : null}
              </form>
            )}
          </div>

          {/* Price Breakdown */}
          <dl className="space-y-2.5 border-t border-border-subtle pt-4 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-ink-secondary">Subtotal</dt>
              <dd className="spread-tabular font-medium text-ink-primary">
                {formatCurrency(totals.subtotal, currency)}
              </dd>
            </div>

            {totals.discountAmount > 0 ? (
              <div className="flex items-center justify-between text-status-success">
                <dt>Discount</dt>
                <dd className="spread-tabular font-medium">
                  &minus;{formatCurrency(totals.discountAmount, currency)}
                </dd>
              </div>
            ) : null}

            <div className="flex items-center justify-between">
              <dt className="text-ink-secondary">Delivery Charges</dt>
              <dd className="spread-tabular font-medium text-ink-primary">
                {totals.shippingCharge === 0 ? (
                  <span className="text-status-success">Free</span>
                ) : (
                  formatCurrency(totals.shippingCharge, currency)
                )}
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

            <div className="flex items-center justify-between border-t border-border-subtle pt-3 text-base font-semibold text-ink-primary">
              <dt>Final Payable Amount</dt>
              <dd className="spread-tabular text-lg font-bold">
                {formatCurrency(totals.totalAmount, currency)}
              </dd>
            </div>
          </dl>

          {isPartialCod && codSelectable ? (
            <div className="rounded-lg border border-accent/25 bg-accent-soft/50 p-3.5 text-xs">
              <p className="font-semibold text-accent">Partial COD Breakdown</p>
              <dl className="mt-2 space-y-1">
                <div className="flex items-center justify-between">
                  <dt className="text-ink-secondary">Pay Now Online</dt>
                  <dd className="spread-tabular font-semibold text-ink-primary">
                    {formatCurrency(codSplit.advanceAmount, currency)}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-ink-secondary">Pay on Delivery</dt>
                  <dd className="spread-tabular font-medium text-ink-primary">
                    {formatCurrency(codSplit.balanceOnDelivery, currency)}
                  </dd>
                </div>
              </dl>
            </div>
          ) : null}

          {settings.expected_delivery_text ? (
            <div className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-secondary px-3 py-2.5 text-xs text-ink-secondary">
              <Truck className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <span>Estimated delivery: {settings.expected_delivery_text}</span>
            </div>
          ) : null}

          <div ref={errorAnchorRef} className="space-y-3">
            {hasUnavailableItems ? (
              <Alert
                variant="error"
                title="Stock changed"
                description="One or more items in your order are no longer available in the selected quantity. Adjust quantities above before paying."
              />
            ) : null}

            {uncertainOrder ? (
              <Alert
                variant="warning"
                title={`Confirming payment for order ${uncertainOrder.orderNumber}`}
                description="Do not pay a second time yet. Click below to check whether your payment has already been confirmed."
                action={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={checkingPaymentStatus}
                    disabled={checkingPaymentStatus || submitting}
                    onClick={onCheckPaymentStatus}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    Check Payment Status
                  </Button>
                }
              />
            ) : null}

            {checkoutError ? (
              <Alert variant="error" title="Checkout update" description={checkoutError} />
            ) : null}
          </div>

          {/* Desktop Pay CTA inside sticky Price Details card */}
          <div ref={payActionRef} className="hidden lg:block">
            <Button
              type="button"
              variant="primary"
              size="lg"
              fullWidth
              loading={submitting}
              disabled={ctaDisabled}
              onClick={onPayNow}
              leftIcon={
                !submitting ? (
                  requiresGatewayPayment ? (
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  )
                ) : undefined
              }
              className="min-h-[50px] text-[15px] font-semibold"
            >
              {ctaLabel}
            </Button>

            {isPartialCod ? (
              <p className="mt-1.5 text-center text-[11px] text-ink-muted">
                Online advance via Razorpay · Remaining{" "}
                {formatCurrency(codSplit.balanceOnDelivery, currency)} on delivery
              </p>
            ) : requiresGatewayPayment ? (
              <p className="mt-1.5 text-center text-[11px] text-ink-muted">
                256-bit SSL encrypted checkout via Razorpay
              </p>
            ) : null}
          </div>

          <div className="pt-1 text-center sm:text-left">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={submitting}
              onClick={onBack}
              leftIcon={<ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Back to Payment Method
            </Button>
          </div>
        </div>
      </div>
    </div>

      {/* Mobile Viewport-Fixed Bottom Pay Bar (non-overlapping with cards) */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-bg-primary/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-6px_24px_-6px_rgba(11,23,54,0.12)] backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-ink-secondary">
              {isPartialCod
                ? "Advance due now"
                : paymentMethod === "cod" && totals.totalAmount > 0
                  ? "Total payable"
                  : "Payable amount"}
            </p>
            <p className="spread-tabular truncate text-base font-bold text-ink-primary">
              {formatCurrency(
                isPartialCod ? codSplit.advanceAmount : totals.totalAmount,
                currency
              )}
            </p>
          </div>

          <Button
            type="button"
            variant="primary"
            size="lg"
            loading={submitting}
            disabled={ctaDisabled}
            onClick={onPayNow}
            leftIcon={
              !submitting ? (
                requiresGatewayPayment ? (
                  <Lock className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Check className="h-4 w-4" aria-hidden="true" />
                )
              ) : undefined
            }
            className="min-h-[48px] flex-1 max-w-[240px] text-[15px] font-semibold"
          >
            {ctaLabel}
          </Button>
        </div>
      </div>
    </>
  );
}
