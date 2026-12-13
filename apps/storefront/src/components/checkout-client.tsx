"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import {
  Check,
  ChevronDown,
  CreditCard,
  IndianRupee,
  Lock,
  MapPin,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Truck,
  Wallet,
  X,
} from "lucide-react";
import {
  addressSchema,
  calculateCodAdvanceSplit,
  calculateOrderTotals,
  formatCurrency,
  type Address,
  type AddressInput,
  type PaymentMethod,
  type PlaceOrderRpcResult,
  type StoreSettings,
} from "@spread/shared";
import {
  Alert,
  Badge,
  Button,
  buttonVariants,
  Checkbox,
  cn,
  EmptyState,
  FormField,
  Input,
  Textarea,
  useToast,
} from "@spread/ui";
import { readGuestCart } from "@/lib/guest-cart";
import type { HydratedCartItem } from "@/lib/types";
import { useCartWishlist } from "./cart-wishlist-provider";
import { StoreImage } from "./store-image";

function getItemAvailabilityIssue(item: HydratedCartItem): string | null {
  if (!item.is_available) {
    return "Currently unavailable";
  }
  if (item.track_inventory && !item.continue_selling_out_of_stock) {
    if (item.stock_quantity <= 0) {
      return "Out of stock";
    }
    if (item.quantity > item.stock_quantity) {
      return `Only ${item.stock_quantity} left in stock`;
    }
  }
  return null;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => {
      open: () => void;
      on: (
        event: "payment.failed",
        callback: (response: {
          error?: { description?: string; metadata?: { payment_id?: string } };
        }) => void
      ) => void;
    };
  }
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  theme?: {
    color?: string;
  };
  modal?: {
    ondismiss?: () => void;
  };
  handler: (response: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }) => void;
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `chk_${crypto.randomUUID()}`;
  }
  return `chk_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export interface CheckoutClientProps {
  items: HydratedCartItem[];
  isBuyNow: boolean;
  buyNowUnavailable?: boolean;
  initialAddresses: Address[];
  userEmail: string;
  userName: string;
  userPhone: string;
  settings: StoreSettings;
  onlinePaymentAvailable: boolean;
  razorpayConfigured: boolean;
}

export function CheckoutClient({
  items,
  isBuyNow,
  buyNowUnavailable = false,
  initialAddresses,
  userEmail,
  userName,
  userPhone,
  settings,
  onlinePaymentAvailable,
  razorpayConfigured,
}: CheckoutClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { refreshCart, mergeGuestCart } = useCartWishlist();
  const currency = settings.currency || "INR";

  const [mobileSummaryOpen, setMobileSummaryOpen] = React.useState(false);
  const [syncingGuestCart, setSyncingGuestCart] = React.useState(false);

  // Safeguard for OAuth / email-link sign-ins landing directly on /checkout with unmerged guest cart items
  React.useEffect(() => {
    if (isBuyNow || items.length > 0) return;
    if (readGuestCart().length === 0) return;
    let active = true;
    setSyncingGuestCart(true);
    void mergeGuestCart()
      .then(() => {
        if (active) {
          router.refresh();
        }
      })
      .finally(() => {
        if (active) {
          setSyncingGuestCart(false);
        }
      });
    return () => {
      active = false;
    };
  }, [isBuyNow, items.length, mergeGuestCart, router]);

  const [addresses, setAddresses] = React.useState<Address[]>(initialAddresses);
  const [selectedAddressId, setSelectedAddressId] = React.useState<string>(
    initialAddresses.find((a) => a.is_default)?.id ?? initialAddresses[0]?.id ?? ""
  );
  const [showAddAddress, setShowAddAddress] = React.useState(
    initialAddresses.length === 0
  );
  const [savingAddress, setSavingAddress] = React.useState(false);

  const codEnabled = settings.payment_settings.cod_enabled;
  const defaultMethod: PaymentMethod = onlinePaymentAvailable
    ? "razorpay"
    : "cod";
  const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>(defaultMethod);
  const [notes, setNotes] = React.useState("");

  // Coupon state
  const [couponInput, setCouponInput] = React.useState("");
  const [appliedCoupon, setAppliedCoupon] = React.useState<{
    code: string;
    discountAmount: number;
  } | null>(null);
  const [couponError, setCouponError] = React.useState<string | null>(null);
  const [validatingCoupon, setValidatingCoupon] = React.useState(false);

  // Order placement & idempotency state
  const [idempotencyKey, setIdempotencyKey] = React.useState<string>(() =>
    generateIdempotencyKey()
  );
  const [submitting, setSubmitting] = React.useState(false);
  const [checkoutError, setCheckoutError] = React.useState<string | null>(null);

  const addressForm = useForm<AddressInput>({
    resolver: zodResolver(addressSchema),
    defaultValues: {
      full_name: userName,
      phone: userPhone,
      address_line_1: "",
      address_line_2: "",
      locality: "",
      city: "",
      state: "",
      postal_code: "",
      country: "India",
      is_default: addresses.length === 0,
    },
  });

  const totals = React.useMemo(
    () =>
      calculateOrderTotals({
        items: items.map((i) => ({
          unitPrice: i.unit_price,
          quantity: i.quantity,
          requiresShipping: i.requires_shipping,
        })),
        discountAmount: appliedCoupon?.discountAmount ?? 0,
        shippingCharge: settings.shipping_charge,
        freeShippingThreshold: settings.free_shipping_threshold,
        taxConfig: settings.tax_configuration,
      }),
    [appliedCoupon, items, settings]
  );

  const codMax = settings.payment_settings.cod_max_order_amount;
  const codOverLimit =
    codMax != null && codMax > 0 && totals.totalAmount > codMax;
  const codMinAdvanceConfig = Math.max(
    0,
    Number(settings.payment_settings.cod_min_advance_amount ?? 0)
  );
  const effectiveMinAdvance =
    codMinAdvanceConfig > 0 && totals.totalAmount > 0
      ? Math.min(totals.totalAmount, codMinAdvanceConfig)
      : 0;

  const [codAdvanceInput, setCodAdvanceInput] = React.useState<string>(() =>
    effectiveMinAdvance > 0 ? String(effectiveMinAdvance) : ""
  );

  React.useEffect(() => {
    if (effectiveMinAdvance <= 0) {
      setCodAdvanceInput("");
      return;
    }
    setCodAdvanceInput((prev) => {
      const parsed = Number(prev);
      if (!prev.trim() || !Number.isFinite(parsed) || parsed < effectiveMinAdvance) {
        return String(effectiveMinAdvance);
      }
      if (parsed > totals.totalAmount) {
        return String(totals.totalAmount);
      }
      return prev;
    });
  }, [effectiveMinAdvance, totals.totalAmount]);

  const parsedCodAdvance = React.useMemo(() => {
    if (effectiveMinAdvance <= 0) return null;
    if (!codAdvanceInput.trim()) return Number.NaN;
    return Number(codAdvanceInput);
  }, [codAdvanceInput, effectiveMinAdvance]);

  const codSplit = React.useMemo(
    () =>
      calculateCodAdvanceSplit({
        totalAmount: totals.totalAmount,
        minAdvanceConfig: codMinAdvanceConfig,
        requestedAdvance: parsedCodAdvance,
      }),
    [codMinAdvanceConfig, parsedCodAdvance, totals.totalAmount]
  );

  const codAdvanceQuickPicks = React.useMemo(() => {
    if (!codSplit.requiresOnlineAdvance || totals.totalAmount <= codSplit.requiredMinAdvance) {
      return [];
    }
    const candidates: { label: string; amount: number }[] = [
      {
        label: `Min ${formatCurrency(codSplit.requiredMinAdvance, currency)}`,
        amount: codSplit.requiredMinAdvance,
      },
    ];
    const quarter = Math.round(totals.totalAmount * 0.25);
    const half = Math.round(totals.totalAmount * 0.5);
    if (quarter > codSplit.requiredMinAdvance && quarter < totals.totalAmount) {
      candidates.push({ label: `25% (${formatCurrency(quarter, currency)})`, amount: quarter });
    }
    if (
      half > codSplit.requiredMinAdvance &&
      half !== quarter &&
      half < totals.totalAmount
    ) {
      candidates.push({ label: `50% (${formatCurrency(half, currency)})`, amount: half });
    }
    return candidates;
  }, [codSplit.requiredMinAdvance, codSplit.requiresOnlineAdvance, currency, totals.totalAmount]);

  const codRequiresMissingGateway = codSplit.requiresOnlineAdvance && !razorpayConfigured;
  const codSelectable = codEnabled && !codOverLimit;
  const noPaymentMethodsAvailable = !codSelectable && !onlinePaymentAvailable;

  const unavailableItems = React.useMemo(
    () =>
      items
        .map((item) => ({ item, reason: getItemAvailabilityIssue(item) }))
        .filter((entry): entry is { item: HydratedCartItem; reason: string } =>
          Boolean(entry.reason)
        ),
    [items]
  );
  const hasUnavailableItems = unavailableItems.length > 0;
  const totalQuantity = React.useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  );

  React.useEffect(() => {
    if (paymentMethod === "cod" && !codSelectable && onlinePaymentAvailable) {
      setPaymentMethod("razorpay");
    } else if (paymentMethod === "razorpay" && !onlinePaymentAvailable && codSelectable) {
      setPaymentMethod("cod");
    }
  }, [codSelectable, onlinePaymentAvailable, paymentMethod]);

  if (syncingGuestCart) {
    return (
      <div className="rounded-lg border border-border-subtle bg-bg-secondary p-8 text-center text-sm text-ink-secondary">
        Syncing your cart items...
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingBag className="h-6 w-6" />}
        title={buyNowUnavailable ? "Selected item is unavailable" : "Nothing to check out"}
        description={
          buyNowUnavailable
            ? "This product or variant is no longer available for purchase. Explore similar items in our catalogue."
            : "Your cart is currently empty. Add products before proceeding to checkout."
        }
        action={
          <Link href="/shop" className={buttonVariants({ variant: "primary" })}>
            Browse Products
          </Link>
        }
      />
    );
  }

  const selectedAddress = addresses.find((a) => a.id === selectedAddressId) ?? null;

  const handleSaveNewAddress = async (values: AddressInput) => {
    if (savingAddress) return;
    setSavingAddress(true);
    try {
      const res = await fetch("/api/addresses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = (await res.json().catch(() => ({}))) as {
        address?: Address;
        addresses?: Address[];
        error?: string;
      };
      if (!res.ok || !data.address) {
        toast({
          variant: "error",
          title: "Could not save address",
          description: data.error ?? "Please review your address fields.",
        });
        return;
      }
      setAddresses(data.addresses ?? [data.address, ...addresses]);
      setSelectedAddressId(data.address.id);
      setShowAddAddress(false);
      addressForm.reset({
        full_name: userName,
        phone: userPhone,
        address_line_1: "",
        address_line_2: "",
        locality: "",
        city: "",
        state: "",
        postal_code: "",
        country: "India",
        is_default: false,
      });
      setIdempotencyKey(generateIdempotencyKey());
      toast({ variant: "success", title: "Address saved" });
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Could not save address. Please check your internet connection.",
      });
    } finally {
      setSavingAddress(false);
    }
  };

  const handleApplyCoupon = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (validatingCoupon) return;
    const code = couponInput.trim().toUpperCase();
    if (!code) return;

    setCouponError(null);
    setValidatingCoupon(true);
    try {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          items: isBuyNow
            ? items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity }))
            : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        valid?: boolean;
        coupon?: { code: string };
        discountAmount?: number;
        error?: string;
      };

      if (!res.ok || !data.valid || !data.coupon) {
        setCouponError(data.error ?? "Coupon code could not be applied.");
        return;
      }

      setAppliedCoupon({
        code: data.coupon.code,
        discountAmount: data.discountAmount ?? 0,
      });
      setCouponInput("");
      setIdempotencyKey(generateIdempotencyKey());
      toast({
        variant: "success",
        title: `Coupon ${data.coupon.code} applied`,
        description: `Saved ${formatCurrency(data.discountAmount ?? 0, currency)}.`,
      });
    } catch {
      setCouponError("Network error while validating coupon. Please check your connection.");
    } finally {
      setValidatingCoupon(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (submitting) return;
    setCheckoutError(null);

    if (hasUnavailableItems) {
      setCheckoutError(
        "One or more items in this order are out of stock or exceed live inventory. Please review your selection before placing the order."
      );
      return;
    }

    if (!selectedAddress) {
      setCheckoutError("Please select or add a delivery address.");
      return;
    }

    if (noPaymentMethodsAvailable) {
      setCheckoutError("No eligible payment methods are currently enabled for this order.");
      return;
    }

    if (paymentMethod === "cod" && codSplit.requiresOnlineAdvance) {
      if (!codSplit.isValid) {
        setCheckoutError(
          codSplit.errorMessage ??
            `Cash on Delivery requires at least ${formatCurrency(codSplit.requiredMinAdvance, currency)} upfront.`
        );
        return;
      }
      if (!razorpayConfigured) {
        setCheckoutError(
          `Cash on Delivery requires a minimum ${formatCurrency(codSplit.requiredMinAdvance, currency)} online advance, but Razorpay credentials are not configured on the server yet.`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shipping_address: {
            full_name: selectedAddress.full_name,
            phone: selectedAddress.phone,
            address_line_1: selectedAddress.address_line_1,
            address_line_2: selectedAddress.address_line_2,
            locality: selectedAddress.locality,
            city: selectedAddress.city,
            state: selectedAddress.state,
            postal_code: selectedAddress.postal_code,
            country: selectedAddress.country,
          },
          payment_method: paymentMethod,
          cod_advance_amount:
            paymentMethod === "cod" && codSplit.requiresOnlineAdvance
              ? codSplit.advanceAmount
              : null,
          coupon_code: appliedCoupon?.code ?? null,
          notes: notes.trim() || null,
          idempotency_key: idempotencyKey,
          items: isBuyNow
            ? items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity }))
            : undefined,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        order?: PlaceOrderRpcResult;
        razorpay?: {
          gateway_order_id: string;
          amount: number;
          currency: string;
          key_id: string | null;
          is_cod_advance?: boolean;
        };
        error?: string;
      };

      if (!res.ok || !data.order) {
        setCheckoutError(data.error ?? "Unable to place your order.");
        // Refresh cart & server data in case an item was deleted, went out of stock, or changed price
        void refreshCart();
        router.refresh();
        setSubmitting(false);
        return;
      }

      const order = data.order;

      // Pure zero-advance COD completes directly without online gateway capture
      if (paymentMethod === "cod" && !data.razorpay) {
        await refreshCart();
        router.push(`/order-confirmation/${order.order_id}`);
        return;
      }

      // Razorpay online checkout flow
      if (!data.razorpay?.gateway_order_id || !data.razorpay.key_id) {
        try {
          await fetch("/api/payments/razorpay/fail", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              order_id: order.order_id,
              reason: "Missing Razorpay session details",
            }),
          });
        } catch {
          // Best-effort rollback notification
        }
        setCheckoutError("Online payment gateway failed to initialize.");
        setIdempotencyKey(generateIdempotencyKey());
        setSubmitting(false);
        return;
      }

      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded || !window.Razorpay) {
        try {
          await fetch("/api/payments/razorpay/fail", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              order_id: order.order_id,
              reason: "Razorpay checkout script failed to load",
            }),
          });
        } catch {
          // Best-effort rollback notification
        }
        setCheckoutError("Could not load Razorpay payment modal. Please try again.");
        setIdempotencyKey(generateIdempotencyKey());
        setSubmitting(false);
        return;
      }

      let handledTerminal = false;
      const reportFailure = async (reason: string, paymentId?: string) => {
        if (handledTerminal) return;
        handledTerminal = true;
        try {
          await fetch("/api/payments/razorpay/fail", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              order_id: order.order_id,
              gateway_payment_id: paymentId ?? null,
              reason,
            }),
          });
        } catch {
          // Network offline during rollback; user still gets clear feedback below
        } finally {
          setIdempotencyKey(generateIdempotencyKey());
          setCheckoutError(reason);
          setSubmitting(false);
        }
      };

      const rzp = new window.Razorpay({
        key: data.razorpay.key_id,
        amount: data.razorpay.amount,
        currency: data.razorpay.currency,
        name: settings.store_name || "Famous Fashion Hub",
        description: data.razorpay.is_cod_advance
          ? `COD Advance — Order ${order.order_number}`
          : `Order ${order.order_number}`,
        order_id: data.razorpay.gateway_order_id,
        prefill: {
          name: selectedAddress.full_name,
          ...(userEmail ? { email: userEmail } : {}),
          contact: selectedAddress.phone,
        },
        theme: {
          color: settings.accent_color || "#1D4ED8",
        },
        modal: {
          ondismiss: () => {
            void reportFailure(
              "Payment window was closed before completion. Reserved stock has been released."
            );
          },
        },
        handler: async (response) => {
          handledTerminal = true;
          try {
            const verifyRes = await fetch("/api/payments/razorpay/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                order_id: order.order_id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });

            const verifyData = (await verifyRes.json()) as {
              verified?: boolean;
              error?: string;
            };

            if (!verifyRes.ok || !verifyData.verified) {
              setCheckoutError(
                verifyData.error ??
                  "Payment could not be verified. Please contact support with your order number."
              );
              setSubmitting(false);
              return;
            }

            await refreshCart();
            router.push(`/order-confirmation/${order.order_id}`);
          } catch {
            setCheckoutError("Network error while verifying payment.");
            setSubmitting(false);
          }
        },
      });

      rzp.on("payment.failed", (failedEvent) => {
        const msg =
          failedEvent.error?.description ||
          "Online payment failed. Reserved stock has been restored.";
        void reportFailure(msg, failedEvent.error?.metadata?.payment_id);
      });

      rzp.open();
    } catch {
      setCheckoutError("Network error while placing order. Please try again.");
      setSubmitting(false);
    }
  };

  const orderSummaryDetails = (
    <div className="space-y-5">
      <ul className="divide-y divide-border-subtle border-y border-border-subtle">
        {items.map((item) => {
          const itemIssue = getItemAvailabilityIssue(item);
          return (
            <li key={item.variant_id} className="flex items-center gap-3 py-3">
              <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded-sm border border-border-subtle bg-bg-secondary">
                <StoreImage
                  src={item.image_url}
                  alt={item.product_name}
                  fill
                  objectPosition="top"
                  sizes="44px"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink-primary">
                  {item.product_name}
                </p>
                <p className="truncate text-xs text-ink-secondary">
                  {item.variant_title} &times; {item.quantity}
                </p>
                {itemIssue ? (
                  <p className="mt-0.5 text-xs font-medium text-status-error">
                    {itemIssue}
                  </p>
                ) : null}
              </div>
              <span className="spread-tabular text-sm font-semibold text-ink-primary">
                {formatCurrency(item.unit_price * item.quantity, currency)}
              </span>
            </li>
          );
        })}
      </ul>

      {/* Coupon Code */}
      <div>
        {appliedCoupon ? (
          <div className="flex items-center justify-between rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-[#14532D]">
              <Tag className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-semibold">{appliedCoupon.code}</span>
              <span>
                (&minus;{formatCurrency(appliedCoupon.discountAmount, currency)})
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setAppliedCoupon(null);
                setIdempotencyKey(generateIdempotencyKey());
              }}
              className="font-medium text-[#15803D] hover:underline"
            >
              Remove
            </button>
          </div>
        ) : (
          <form onSubmit={handleApplyCoupon} className="space-y-1.5">
            <div className="flex gap-2">
              <Input
                value={couponInput}
                onChange={(e) => {
                  setCouponInput(e.target.value.toUpperCase());
                  if (couponError) setCouponError(null);
                }}
                placeholder="Coupon code"
                aria-label="Coupon code"
                inputSize="sm"
                error={Boolean(couponError)}
              />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                loading={validatingCoupon}
                disabled={!couponInput.trim()}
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

      {/* Totals */}
      <dl className="space-y-2.5 border-t border-border-subtle pt-4 text-sm">
        <div className="flex items-center justify-between">
          <dt className="text-ink-secondary">Subtotal</dt>
          <dd className="spread-tabular font-medium text-ink-primary">
            {formatCurrency(totals.subtotal, currency)}
          </dd>
        </div>

        {totals.discountAmount > 0 ? (
          <div className="flex items-center justify-between text-status-success">
            <dt>Coupon Discount</dt>
            <dd className="spread-tabular font-medium">
              &minus;{formatCurrency(totals.discountAmount, currency)}
            </dd>
          </div>
        ) : null}

        <div className="flex items-center justify-between">
          <dt className="text-ink-secondary">Shipping</dt>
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

        <div className="flex items-center justify-between border-t border-border-subtle pt-3 text-base font-semibold text-ink-primary">
          <dt>Order Total</dt>
          <dd className="spread-tabular text-lg">
            {formatCurrency(totals.totalAmount, currency)}
          </dd>
        </div>
      </dl>

      {paymentMethod === "cod" && codSplit.requiresOnlineAdvance && codSelectable ? (
        <div className="rounded-xl border border-accent/25 bg-gradient-to-br from-[#F4F8FF] via-white to-[#EAF2FF] p-3.5 shadow-subtle">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-accent">
            Partial COD Payment Split
          </p>
          <dl className="mt-2.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="font-medium text-ink-primary">Pay Now Online (Advance)</dt>
              <dd className="spread-tabular font-bold text-accent">
                {codSplit.isValid
                  ? formatCurrency(codSplit.advanceAmount, currency)
                  : formatCurrency(codSplit.requiredMinAdvance, currency)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-ink-secondary">Pay Cash / UPI on Delivery</dt>
              <dd className="spread-tabular font-semibold text-ink-primary">
                {codSplit.isValid
                  ? formatCurrency(codSplit.balanceOnDelivery, currency)
                  : formatCurrency(
                      Math.max(0, totals.totalAmount - codSplit.requiredMinAdvance),
                      currency
                    )}
              </dd>
            </div>
          </dl>
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
      {/* Mobile-only Top Collapsible Order Summary Accordion */}
      <div className="lg:hidden">
        <div className="overflow-hidden rounded-lg border border-border-subtle bg-bg-secondary">
          <button
            type="button"
            aria-expanded={mobileSummaryOpen}
            onClick={() => setMobileSummaryOpen((open) => !open)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-bg-tertiary/60"
          >
            <div className="flex items-center gap-2 text-sm font-medium text-ink-primary">
              <ShoppingBag className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <span>
                {mobileSummaryOpen ? "Hide order summary" : "Show order summary"}
              </span>
              <span className="spread-tabular text-xs text-ink-secondary">
                ({totalQuantity} {totalQuantity === 1 ? "item" : "items"})
              </span>
              <ChevronDown
                className={cn(
                  "h-4 w-4 shrink-0 text-ink-secondary transition-transform duration-150",
                  mobileSummaryOpen && "rotate-180"
                )}
                aria-hidden="true"
              />
            </div>
            <span className="spread-tabular shrink-0 text-base font-semibold text-ink-primary">
              {formatCurrency(totals.totalAmount, currency)}
            </span>
          </button>

          {mobileSummaryOpen ? (
            <div className="border-t border-border-subtle bg-bg-primary p-4">
              {orderSummaryDetails}
            </div>
          ) : null}
        </div>
      </div>

      {/* Left column: Customer info, Delivery address, Payment method */}
      <div className="space-y-6 lg:col-span-7">
        {hasUnavailableItems ? (
          <Alert
            variant="error"
            title="Item availability changed"
            description={`${unavailableItems
              .map(({ item, reason }) => `${item.product_name} (${reason})`)
              .join("; ")}. Update quantities or choose another variant before placing your order.`}
            action={
              <Link
                href={
                  isBuyNow && unavailableItems[0]
                    ? `/product/${unavailableItems[0].item.product_slug}`
                    : "/cart"
                }
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                {isBuyNow ? "Return to Product" : "Review Cart"}
              </Link>
            }
          />
        ) : null}

        {checkoutError ? (
          <Alert
            variant="error"
            title="Checkout issue"
            description={checkoutError}
            onDismiss={() => setCheckoutError(null)}
          />
        ) : null}

        {/* Customer Info */}
        <section className="ffh-surface-elevated rounded-xl border border-border-subtle bg-bg-primary p-6">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft font-mono text-[11px] font-bold text-accent ring-1 ring-accent/20">
              01
            </span>
            <h2 className="font-display text-base font-semibold text-ink-primary">
              Customer Information
            </h2>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-secondary">
            <div>
              <p className="font-medium text-ink-primary">{userName || "Famous Fashion Hub Customer"}</p>
              <p>{userEmail}</p>
            </div>
            <Link
              href="/account/profile"
              className="text-xs font-medium text-accent hover:text-accent-hover"
            >
              Edit profile
            </Link>
          </div>
        </section>

        {/* Shipping Address */}
        <section className="ffh-surface-elevated rounded-xl border border-border-subtle bg-bg-primary p-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft font-mono text-[11px] font-bold text-accent ring-1 ring-accent/20">
                02
              </span>
              <MapPin className="h-4 w-4 text-accent" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-ink-primary">
                Delivery Address
              </h2>
            </div>
            {addresses.length > 0 ? (
              <Button
                variant="outline"
                size="sm"
                leftIcon={showAddAddress ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                onClick={() => setShowAddAddress((v) => !v)}
              >
                {showAddAddress ? "Cancel" : "Add New Address"}
              </Button>
            ) : null}
          </div>

          {addresses.length > 0 ? (
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {addresses.map((addr) => {
                const selected = addr.id === selectedAddressId;
                return (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => {
                      setSelectedAddressId(addr.id);
                      setIdempotencyKey(generateIdempotencyKey());
                    }}
                    className={cn(
                      "flex flex-col items-start rounded-lg border p-4 text-left transition-colors",
                      selected
                        ? "border-accent bg-accent-soft/50 ring-1 ring-accent"
                        : "border-border-subtle bg-bg-primary hover:border-[#CFD4DF]"
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink-primary">
                        {addr.full_name}
                      </span>
                      {addr.is_default ? (
                        <Badge variant="secondary" size="sm">
                          Default
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">{addr.phone}</p>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                      {addr.address_line_1}
                      {addr.address_line_2 ? `, ${addr.address_line_2}` : ""}
                      {addr.locality ? `, ${addr.locality}` : ""}
                      <br />
                      {addr.city}, {addr.state} — {addr.postal_code}
                      <br />
                      {addr.country}
                    </p>
                  </button>
                );
              })}
            </div>
          ) : null}

          {showAddAddress ? (
            <form
              onSubmit={addressForm.handleSubmit(handleSaveNewAddress)}
              className="mt-5 space-y-4 border-t border-border-subtle pt-5"
              noValidate
            >
              <p className="text-sm font-semibold text-ink-primary">Add Delivery Address</p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  label="Recipient Full Name"
                  required
                  error={addressForm.formState.errors.full_name?.message}
                >
                  <Input {...addressForm.register("full_name")} placeholder="Aarav Sharma" />
                </FormField>
                <FormField
                  label="Phone Number"
                  required
                  error={addressForm.formState.errors.phone?.message}
                >
                  <Input {...addressForm.register("phone")} placeholder="+91 98765 43210" />
                </FormField>
              </div>

              <FormField
                label="Address Line 1"
                required
                error={addressForm.formState.errors.address_line_1?.message}
              >
                <Input
                  {...addressForm.register("address_line_1")}
                  placeholder="Flat / House No., Building, Street"
                />
              </FormField>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  label="Address Line 2"
                  error={addressForm.formState.errors.address_line_2?.message}
                >
                  <Input
                    {...addressForm.register("address_line_2")}
                    placeholder="Apartment, Landmark (optional)"
                  />
                </FormField>
                <FormField
                  label="Locality / Area"
                  error={addressForm.formState.errors.locality?.message}
                >
                  <Input {...addressForm.register("locality")} placeholder="Optional" />
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormField
                  label="City"
                  required
                  error={addressForm.formState.errors.city?.message}
                >
                  <Input {...addressForm.register("city")} placeholder="Bengaluru" />
                </FormField>
                <FormField
                  label="State"
                  required
                  error={addressForm.formState.errors.state?.message}
                >
                  <Input {...addressForm.register("state")} placeholder="Karnataka" />
                </FormField>
                <FormField
                  label="Postal / PIN Code"
                  required
                  error={addressForm.formState.errors.postal_code?.message}
                >
                  <Input {...addressForm.register("postal_code")} placeholder="560001" />
                </FormField>
              </div>

              <FormField
                label="Country"
                required
                error={addressForm.formState.errors.country?.message}
              >
                <Input {...addressForm.register("country")} />
              </FormField>

              <Checkbox
                label="Set as default delivery address"
                checked={Boolean(addressForm.watch("is_default"))}
                onCheckedChange={(checked) => addressForm.setValue("is_default", checked)}
              />

              <div className="flex justify-end gap-2">
                {addresses.length > 0 ? (
                  <Button
                    variant="outline"
                    onClick={() => setShowAddAddress(false)}
                  >
                    Cancel
                  </Button>
                ) : null}
                <Button type="submit" loading={savingAddress}>
                  Save Address
                </Button>
              </div>
            </form>
          ) : null}
        </section>

        {/* Payment Method */}
        <section className="ffh-surface-elevated rounded-xl border border-border-subtle bg-bg-primary p-6">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft font-mono text-[11px] font-bold text-accent ring-1 ring-accent/20">
              03
            </span>
            <CreditCard className="h-4 w-4 text-accent" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-ink-primary">
              Payment Method
            </h2>
          </div>

          {noPaymentMethodsAvailable ? (
            <Alert
              variant="warning"
              className="mt-4"
              title="No payment method currently available"
              description="Please contact store support or review order limits."
            />
          ) : (
            <div className="mt-4 space-y-3.5">
              {onlinePaymentAvailable ? (
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod("razorpay");
                    setIdempotencyKey(generateIdempotencyKey());
                  }}
                  className={cn(
                    "flex w-full items-start justify-between gap-4 rounded-xl border p-4 text-left transition-all duration-150",
                    paymentMethod === "razorpay"
                      ? "border-accent bg-accent-soft/65 shadow-card ring-1 ring-accent"
                      : "border-border-subtle bg-bg-primary hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-subtle"
                  )}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-ink-primary">
                        Online Payment (Razorpay)
                      </p>
                      <Badge variant="accent" size="sm">
                        Instant Confirmation
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">
                      Pay securely via UPI, Credit/Debit Card, or NetBanking with server-verified confirmation.
                    </p>
                  </div>
                  <span
                    className={cn(
                      "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                      paymentMethod === "razorpay"
                        ? "border-accent bg-accent text-white shadow-subtle"
                        : "border-[#CFD4DF]"
                    )}
                  >
                    {paymentMethod === "razorpay" ? <Check className="h-3 w-3" /> : null}
                  </span>
                </button>
              ) : null}

              {codEnabled ? (
                <div
                  className={cn(
                    "overflow-hidden rounded-xl border transition-all duration-150",
                    paymentMethod === "cod" && codSelectable
                      ? "border-accent bg-accent-soft/45 shadow-card ring-1 ring-accent"
                      : "border-border-subtle bg-bg-primary hover:border-accent/40 hover:shadow-subtle",
                    !codSelectable && "opacity-60"
                  )}
                >
                  <button
                    type="button"
                    disabled={!codSelectable}
                    onClick={() => {
                      setPaymentMethod("cod");
                      setIdempotencyKey(generateIdempotencyKey());
                    }}
                    className="flex w-full items-start justify-between gap-4 p-4 text-left disabled:cursor-not-allowed"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-ink-primary">
                          Cash on Delivery (COD)
                        </p>
                        {codSplit.requiresOnlineAdvance && codSelectable ? (
                          <Badge variant="accent" size="sm">
                            Min {formatCurrency(codSplit.requiredMinAdvance, currency)} Upfront
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs text-ink-secondary">
                        {codOverLimit && codMax != null
                          ? `Unavailable for orders above ${formatCurrency(codMax, currency)}.`
                          : codSplit.requiresOnlineAdvance
                            ? `Pay at least ${formatCurrency(codSplit.requiredMinAdvance, currency)} online now to confirm your COD order, and pay the remaining balance upon delivery.`
                            : "Pay in cash or UPI upon delivery of your order."}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                        paymentMethod === "cod" && codSelectable
                          ? "border-accent bg-accent text-white shadow-subtle"
                          : "border-[#CFD4DF]"
                      )}
                    >
                      {paymentMethod === "cod" && codSelectable ? (
                        <Check className="h-3 w-3" />
                      ) : null}
                    </span>
                  </button>

                  {paymentMethod === "cod" && codSelectable && codSplit.requiresOnlineAdvance ? (
                    <div className="space-y-4 border-t border-accent/20 bg-white/95 px-4 pb-4 pt-4">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-lg border border-accent/25 bg-accent-soft/65 p-3 shadow-subtle">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-accent">
                            <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Pay Now Online</span>
                          </div>
                          <p className="spread-tabular mt-1 font-display text-lg font-bold text-ink-primary">
                            {codSplit.isValid
                              ? formatCurrency(codSplit.advanceAmount, currency)
                              : formatCurrency(codSplit.requiredMinAdvance, currency)}
                          </p>
                          <p className="mt-0.5 text-[11px] text-ink-secondary">
                            Verified via Razorpay (UPI / Card)
                          </p>
                        </div>

                        <div className="rounded-lg border border-border-subtle bg-bg-secondary/75 p-3">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary">
                            <Truck className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                            <span>Balance on Delivery</span>
                          </div>
                          <p className="spread-tabular mt-1 font-display text-lg font-bold text-ink-primary">
                            {codSplit.isValid
                              ? formatCurrency(codSplit.balanceOnDelivery, currency)
                              : formatCurrency(
                                  Math.max(0, totals.totalAmount - codSplit.requiredMinAdvance),
                                  currency
                                )}
                          </p>
                          <p className="mt-0.5 text-[11px] text-ink-secondary">
                            {codSplit.balanceOnDelivery > 0
                              ? "Pay in cash or UPI to courier"
                              : "Full order covered by advance"}
                          </p>
                        </div>
                      </div>

                      {totals.totalAmount > codSplit.requiredMinAdvance ? (
                        <div className="space-y-2.5">
                          <FormField
                            label={`Advance Amount to Pay Now (${currency})`}
                            hint={`Minimum ${formatCurrency(codSplit.requiredMinAdvance, currency)} required · Maximum ${formatCurrency(totals.totalAmount, currency)}.`}
                            error={!codSplit.isValid ? codSplit.errorMessage : undefined}
                          >
                            <Input
                              type="number"
                              min={codSplit.requiredMinAdvance}
                              max={totals.totalAmount}
                              step="1"
                              inputSize="sm"
                              leftIcon={<IndianRupee className="h-3.5 w-3.5" />}
                              value={codAdvanceInput}
                              error={!codSplit.isValid}
                              onChange={(e) => {
                                setCodAdvanceInput(e.target.value);
                                setIdempotencyKey(generateIdempotencyKey());
                              }}
                              aria-label="COD advance payment amount"
                            />
                          </FormField>

                          {codAdvanceQuickPicks.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {codAdvanceQuickPicks.map((preset) => {
                                const isCurrent =
                                  codSplit.isValid &&
                                  Math.abs(codSplit.advanceAmount - preset.amount) < 0.01;
                                return (
                                  <button
                                    key={preset.label}
                                    type="button"
                                    onClick={() => {
                                      setCodAdvanceInput(String(preset.amount));
                                      setIdempotencyKey(generateIdempotencyKey());
                                    }}
                                    className={cn(
                                      "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all",
                                      isCurrent
                                        ? "border-accent bg-accent text-white shadow-subtle"
                                        : "border-border-subtle bg-bg-secondary text-ink-secondary hover:border-accent/40 hover:text-accent"
                                    )}
                                  >
                                    {preset.label}
                                  </button>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <p className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-secondary/70 px-3 py-2 text-xs text-ink-secondary">
                          <ShieldCheck className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                          <span>
                            Order total is under {formatCurrency(codMinAdvanceConfig, currency)}, so the full{" "}
                            <strong className="text-ink-primary">
                              {formatCurrency(totals.totalAmount, currency)}
                            </strong>{" "}
                            is paid upfront to confirm your order.
                          </span>
                        </p>
                      )}

                      {codRequiresMissingGateway ? (
                        <Alert
                          variant="warning"
                          title="Online advance payment gateway not configured"
                          description={`Cash on Delivery requires a minimum ${formatCurrency(codSplit.requiredMinAdvance, currency)} online advance via Razorpay. Server-side Razorpay API credentials must be configured before Partial COD orders can be captured.`}
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}

          {/* Optional Order Notes */}
          <div className="mt-5 border-t border-border-subtle pt-5">
            <FormField
              label="Delivery Notes (Optional)"
              hint="Gate code, preferred delivery window, or special handling instructions."
            >
              <Textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any delivery instructions..."
              />
            </FormField>
          </div>
        </section>
      </div>

      {/* Right column: Live Server Order Summary + Coupon + Place Order */}
      <div className="lg:col-span-5">
        <div className="sticky top-24 space-y-5 rounded-2xl border border-[#C7DAFA] bg-bg-primary p-6 shadow-floating ring-1 ring-inset ring-white/80">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-ink-primary">
              Order Summary
            </h2>
            <Badge variant="secondary" size="sm">
              {totalQuantity} {totalQuantity === 1 ? "item" : "items"}
            </Badge>
          </div>

          {orderSummaryDetails}

          {settings.expected_delivery_text ? (
            <div className="flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-secondary/80 px-3.5 py-2.5 text-xs text-ink-secondary">
              <Truck className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <span>Estimated delivery: {settings.expected_delivery_text}</span>
            </div>
          ) : null}

          <Button
            size="lg"
            fullWidth
            loading={submitting}
            disabled={
              !selectedAddress ||
              noPaymentMethodsAvailable ||
              hasUnavailableItems ||
              (paymentMethod === "cod" &&
                codSplit.requiresOnlineAdvance &&
                (!codSplit.isValid || codRequiresMissingGateway))
            }
            leftIcon={<Lock className="h-4 w-4" />}
            onClick={handlePlaceOrder}
          >
            {hasUnavailableItems
              ? "Item Unavailable"
              : paymentMethod === "razorpay"
                ? `Pay ${formatCurrency(totals.totalAmount, currency)}`
                : codSplit.requiresOnlineAdvance
                  ? codSplit.balanceOnDelivery > 0
                    ? `Pay ${formatCurrency(
                        codSplit.isValid ? codSplit.advanceAmount : codSplit.requiredMinAdvance,
                        currency
                      )} Advance & Place COD Order`
                    : `Pay ${formatCurrency(totals.totalAmount, currency)} & Confirm Order`
                  : `Place Order (${formatCurrency(totals.totalAmount, currency)})`}
          </Button>
        </div>
      </div>
    </div>
  );
}
