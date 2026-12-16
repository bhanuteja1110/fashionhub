"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import {
  addressSchema,
  calculateCodAdvanceSplit,
  calculateOrderTotals,
  checkoutContactStepSchema,
  checkoutDeliveryStepSchema,
  composeStreetAddressLine1,
  formatCurrency,
  formatPhoneForRazorpay,
  validateIndianMobileNumber,
  validateIndianPinCode,
  type Address,
  type PaymentMethod,
  type PlaceOrderRpcResult,
  type StoreSettings,
} from "@spread/shared";
import { buttonVariants, EmptyState, useToast } from "@spread/ui";
import { readGuestCart, writeGuestCart } from "@/lib/guest-cart";
import type { HydratedCartItem } from "@/lib/types";
import { useCartWishlist } from "./cart-wishlist-provider";
import { CheckoutStepper } from "./checkout/checkout-stepper";
import {
  buildDraftStorageKey,
  clearSessionDraft,
  fetchWithTimeout,
  generateIdempotencyKey,
  getItemAvailabilityIssue,
  loadRazorpayScript,
  readSavedGuestProfile,
  readSessionDraft,
  saveGuestProfileToDevice,
  writeSessionDraft,
  type CheckoutContactValues,
  type CheckoutDeliveryValues,
  type CheckoutStep,
  type PaymentStage,
} from "./checkout/checkout-types";
import { StepContact } from "./checkout/step-contact";
import { StepDelivery } from "./checkout/step-delivery";
import { StepPayment } from "./checkout/step-payment";
import { StepSummary, type ResolvedAddressSummary } from "./checkout/step-summary";

export interface CheckoutClientProps {
  items: HydratedCartItem[];
  isBuyNow: boolean;
  isGuest?: boolean;
  buyNowUnavailable?: boolean;
  initialAddresses: Address[];
  userEmail: string;
  userName: string;
  userPhone: string;
  settings: StoreSettings;
  onlinePaymentAvailable: boolean;
  razorpayConfigured: boolean;
}

function buildStepHistoryUrl(step: CheckoutStep): string {
  const url = new URL(window.location.href);
  url.searchParams.set("step", String(step));
  return `${url.pathname}${url.search}${url.hash}`;
}

export function CheckoutClient({
  items: initialItems,
  isBuyNow,
  isGuest = false,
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

  const [items, setItems] = React.useState<HydratedCartItem[]>(initialItems);
  const submittingRef = React.useRef(false);
  const activeOrderIdRef = React.useRef<string | null>(null);
  const savedCustomAddressFingerprintRef = React.useRef<string | null>(null);
  const lastFailureRef = React.useRef<{ reason: string; paymentId?: string } | null>(
    null
  );
  const topAnchorRef = React.useRef<HTMLDivElement | null>(null);
  const errorAnchorRef = React.useRef<HTMLDivElement | null>(null);
  const payActionRef = React.useRef<HTMLDivElement | null>(null);
  const draftHydratedRef = React.useRef(false);

  const draftStorageKey = React.useMemo(
    () => buildDraftStorageKey({ isBuyNow, isGuest, items }),
    [isBuyNow, isGuest, items]
  );

  React.useEffect(() => {
    if (submittingRef.current || activeOrderIdRef.current) return;
    if (initialItems.length > 0 || items.length === 0) {
      setItems(initialItems);
    }
  }, [initialItems, items.length]);

  const [syncingGuestCart, setSyncingGuestCart] = React.useState(
    () => isGuest && !isBuyNow && initialItems.length === 0
  );

  // Hydrate guest cart OR merge guest cart cleanly when user signs in
  React.useEffect(() => {
    if (isBuyNow || initialItems.length > 0) {
      setSyncingGuestCart(false);
      return;
    }
    const guestEntries = readGuestCart();
    if (guestEntries.length === 0) {
      setSyncingGuestCart(false);
      return;
    }

    let active = true;
    setSyncingGuestCart(true);

    if (isGuest) {
      const query = guestEntries.map((e) => `${e.variant_id}:${e.quantity}`).join(",");
      void fetch(`/api/cart?variants=${encodeURIComponent(query)}`, {
        cache: "no-store",
      })
        .then((res) => (res.ok ? res.json() : { items: [] }))
        .then((data: { items?: HydratedCartItem[] }) => {
          if (active) {
            setItems(data.items ?? []);
          }
        })
        .catch(() => {
          // Retain current empty state gracefully
        })
        .finally(() => {
          if (active) {
            setSyncingGuestCart(false);
          }
        });
      return () => {
        active = false;
      };
    }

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
  }, [isBuyNow, isGuest, initialItems.length, mergeGuestCart, router]);

  // Step & workflow state
  const defaultSavedAddress =
    initialAddresses.find((a) => a.is_default) ?? initialAddresses[0];
  const [step, setStep] = React.useState<CheckoutStep>(1);
  const [maxReachedStep, setMaxReachedStep] = React.useState<CheckoutStep>(1);

  // Step 1 Contact State
  const [contact, setContact] = React.useState<CheckoutContactValues>(() => ({
    full_name: userName || defaultSavedAddress?.full_name || "",
    phone: userPhone || defaultSavedAddress?.phone || "",
    email: userEmail || "",
  }));
  const [contactErrors, setContactErrors] = React.useState<
    Partial<Record<keyof CheckoutContactValues, string>>
  >({});

  // Step 2 Delivery Address State
  const [addresses, setAddresses] = React.useState<Address[]>(initialAddresses);
  const [selectedAddressId, setSelectedAddressId] = React.useState<string>(
    defaultSavedAddress?.id ?? ""
  );
  const [useNewAddressForm, setUseNewAddressForm] = React.useState<boolean>(
    isGuest || initialAddresses.length === 0
  );
  const [delivery, setDelivery] = React.useState<CheckoutDeliveryValues>({
    house_number: "",
    street_area: "",
    landmark: "",
    city: "",
    state: "",
    postal_code: "",
    country: "India",
  });
  const [deliveryErrors, setDeliveryErrors] = React.useState<
    Partial<Record<keyof CheckoutDeliveryValues | "selection", string>>
  >({});
  const [saveToAccount, setSaveToAccount] = React.useState<boolean>(
    !isGuest && initialAddresses.length === 0
  );
  const [rememberOnDevice, setRememberOnDevice] = React.useState<boolean>(true);
  const [savingAddress, setSavingAddress] = React.useState<boolean>(false);

  // Step 3 Payment State
  const codEnabled = settings.payment_settings.cod_enabled;
  const defaultMethod: PaymentMethod = onlinePaymentAvailable
    ? "razorpay"
    : "cod";
  const [paymentMethod, setPaymentMethod] =
    React.useState<PaymentMethod>(defaultMethod);
  const [notes, setNotes] = React.useState<string>("");
  const [paymentStepError, setPaymentStepError] = React.useState<string | null>(
    null
  );

  // Step 4 Coupon, Payment Stage & Recovery State
  const [couponInput, setCouponInput] = React.useState<string>("");
  const [appliedCoupon, setAppliedCoupon] = React.useState<{
    code: string;
    discountAmount: number;
  } | null>(null);
  const [couponError, setCouponError] = React.useState<string | null>(null);
  const [validatingCoupon, setValidatingCoupon] = React.useState<boolean>(false);

  const [idempotencyKey, setIdempotencyKey] = React.useState<string>(() =>
    generateIdempotencyKey()
  );
  const [paymentStage, setPaymentStage] = React.useState<PaymentStage>("idle");
  const submitting = paymentStage !== "idle";
  const [checkoutError, setCheckoutError] = React.useState<string | null>(null);
  const [uncertainOrder, setUncertainOrder] = React.useState<{
    orderId: string;
    orderNumber: string;
  } | null>(null);
  const [checkingPaymentStatus, setCheckingPaymentStatus] =
    React.useState<boolean>(false);

  // Order totals calculation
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
    if (
      !codSplit.requiresOnlineAdvance ||
      totals.totalAmount <= codSplit.requiredMinAdvance
    ) {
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
      candidates.push({
        label: `25% (${formatCurrency(quarter, currency)})`,
        amount: quarter,
      });
    }
    if (
      half > codSplit.requiredMinAdvance &&
      half !== quarter &&
      half < totals.totalAmount
    ) {
      candidates.push({
        label: `50% (${formatCurrency(half, currency)})`,
        amount: half,
      });
    }
    return candidates;
  }, [
    codSplit.requiredMinAdvance,
    codSplit.requiresOnlineAdvance,
    currency,
    totals.totalAmount,
  ]);

  const codRequiresMissingGateway =
    codSplit.requiresOnlineAdvance && !razorpayConfigured;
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

  // Restore session draft or saved guest device profile once on client mount
  React.useEffect(() => {
    if (draftHydratedRef.current) return;
    draftHydratedRef.current = true;

    const draft = readSessionDraft(draftStorageKey);
    if (draft) {
      const nextContact: CheckoutContactValues = {
        full_name: draft.contact?.full_name ?? contact.full_name,
        phone: draft.contact?.phone ?? contact.phone,
        email: draft.contact?.email ?? contact.email,
      };
      const nextDelivery: CheckoutDeliveryValues = {
        house_number: draft.delivery?.house_number ?? "",
        street_area: draft.delivery?.street_area ?? "",
        landmark: draft.delivery?.landmark ?? "",
        city: draft.delivery?.city ?? "",
        state: draft.delivery?.state ?? "",
        postal_code: draft.delivery?.postal_code ?? "",
        country: draft.delivery?.country?.trim() || "India",
      };

      const savedAddrStillExists =
        !isGuest &&
        typeof draft.selectedAddressId === "string" &&
        addresses.some((a) => a.id === draft.selectedAddressId);

      const nextSelectedAddressId = savedAddrStillExists
        ? (draft.selectedAddressId as string)
        : (defaultSavedAddress?.id ?? "");

      const nextUseNew =
        isGuest || addresses.length === 0
          ? true
          : Boolean(draft.useNewAddressForm);

      setContact(nextContact);
      setDelivery(nextDelivery);
      setSelectedAddressId(nextSelectedAddressId);
      setUseNewAddressForm(nextUseNew);
      if (typeof draft.saveToAccount === "boolean") {
        setSaveToAccount(draft.saveToAccount);
      }
      if (typeof draft.rememberOnDevice === "boolean") {
        setRememberOnDevice(draft.rememberOnDevice);
      }
      if (
        (draft.paymentMethod === "razorpay" && onlinePaymentAvailable) ||
        (draft.paymentMethod === "cod" && codSelectable)
      ) {
        setPaymentMethod(draft.paymentMethod);
      }
      if (typeof draft.codAdvanceInput === "string" && draft.codAdvanceInput) {
        setCodAdvanceInput(draft.codAdvanceInput);
      }
      if (typeof draft.notes === "string") {
        setNotes(draft.notes);
      }
      if (
        draft.appliedCoupon &&
        typeof draft.appliedCoupon.code === "string" &&
        typeof draft.appliedCoupon.discountAmount === "number"
      ) {
        setAppliedCoupon(draft.appliedCoupon);
      }

      // Verify validity before permitting restored steps > 1
      const contactOk = checkoutContactStepSchema.safeParse(nextContact).success;
      const savedOk = Boolean(
        !nextUseNew &&
          nextSelectedAddressId &&
          addresses.find((a) => a.id === nextSelectedAddressId)
      );
      const customOk =
        nextUseNew && checkoutDeliveryStepSchema.safeParse(nextDelivery).success;
      const deliveryOk = savedOk || customOk;

      const requestedStep =
        typeof draft.step === "number" && draft.step >= 1 && draft.step <= 4
          ? (draft.step as CheckoutStep)
          : 1;
      const clampedStep: CheckoutStep = !contactOk
        ? 1
        : !deliveryOk
          ? (Math.min(requestedStep, 2) as CheckoutStep)
          : requestedStep;
      const nextMax: CheckoutStep = !contactOk
        ? 1
        : !deliveryOk
          ? 2
          : (Math.max(
              clampedStep,
              Math.min(4, draft.maxReachedStep ?? clampedStep)
            ) as CheckoutStep);

      setStep(clampedStep);
      setMaxReachedStep(nextMax);
      window.history.replaceState(
        { ffhCheckoutStep: clampedStep },
        "",
        buildStepHistoryUrl(clampedStep)
      );
      return;
    }

    if (isGuest) {
      const savedGuest = readSavedGuestProfile();
      if (savedGuest) {
        setContact((prev) => ({
          full_name: savedGuest.contact.full_name || prev.full_name,
          phone: savedGuest.contact.phone || prev.phone,
          email: savedGuest.contact.email || prev.email,
        }));
        setDelivery((prev) => ({
          house_number: savedGuest.delivery.house_number || prev.house_number,
          street_area: savedGuest.delivery.street_area || prev.street_area,
          landmark: savedGuest.delivery.landmark || prev.landmark,
          city: savedGuest.delivery.city || prev.city,
          state: savedGuest.delivery.state || prev.state,
          postal_code: savedGuest.delivery.postal_code || prev.postal_code,
          country: savedGuest.delivery.country || prev.country || "India",
        }));
      }
    }

    window.history.replaceState({ ffhCheckoutStep: 1 }, "", buildStepHistoryUrl(1));
    // Intentionally initialize once after mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftStorageKey]);

  // Persist current checkout draft to sessionStorage continuously
  React.useEffect(() => {
    if (!draftHydratedRef.current) return;
    writeSessionDraft(draftStorageKey, {
      step,
      maxReachedStep,
      contact,
      delivery,
      selectedAddressId,
      useNewAddressForm,
      saveToAccount,
      rememberOnDevice,
      paymentMethod,
      codAdvanceInput,
      notes,
      appliedCoupon,
    });
  }, [
    appliedCoupon,
    codAdvanceInput,
    contact,
    delivery,
    draftStorageKey,
    maxReachedStep,
    notes,
    paymentMethod,
    rememberOnDevice,
    saveToAccount,
    selectedAddressId,
    step,
    useNewAddressForm,
  ]);

  // Browser Back / Forward navigation handler preserving checkout state
  React.useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (submittingRef.current) {
        window.history.pushState(
          { ffhCheckoutStep: step },
          "",
          buildStepHistoryUrl(step)
        );
        return;
      }

      const stateStep = (event.state as { ffhCheckoutStep?: unknown } | null)
        ?.ffhCheckoutStep;
      const paramStep = Number(
        new URLSearchParams(window.location.search).get("step")
      );
      const rawStep =
        typeof stateStep === "number" ? stateStep : paramStep;

      if (rawStep >= 1 && rawStep <= 4) {
        const safeStep = Math.min(rawStep, maxReachedStep) as CheckoutStep;
        setStep(safeStep);
        setCheckoutError(null);
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [maxReachedStep, step]);

  const rotateIdempotencyIfIdle = React.useCallback(() => {
    if (!submittingRef.current && !activeOrderIdRef.current) {
      setIdempotencyKey(generateIdempotencyKey());
      setUncertainOrder(null);
      savedCustomAddressFingerprintRef.current = null;
    }
  }, []);

  const goToStep = React.useCallback(
    (nextStep: CheckoutStep) => {
      setStep(nextStep);
      setMaxReachedStep((prev) =>
        nextStep > prev ? nextStep : prev
      );
      setCheckoutError(null);
      setPaymentStepError(null);

      if (typeof window !== "undefined") {
        window.history.pushState(
          { ffhCheckoutStep: nextStep },
          "",
          buildStepHistoryUrl(nextStep)
        );
        window.requestAnimationFrame(() => {
          topAnchorRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        });
      }
    },
    []
  );

  const surfaceCheckoutError = React.useCallback(
    (message: string, target?: HTMLElement | null) => {
      setCheckoutError(message);
      window.requestAnimationFrame(() => {
        const node = target ?? errorAnchorRef.current ?? payActionRef.current;
        node?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    },
    []
  );

  const finalizePostOrderCart = React.useCallback(async () => {
    clearSessionDraft(draftStorageKey);
    if (isGuest && !isBuyNow) {
      writeGuestCart([]);
    }
    await refreshCart();
  }, [draftStorageKey, isBuyNow, isGuest, refreshCart]);

  const selectedSavedAddress = React.useMemo(
    () => addresses.find((a) => a.id === selectedAddressId) ?? null,
    [addresses, selectedAddressId]
  );

  const resolvedDeliverySummary: ResolvedAddressSummary = React.useMemo(() => {
    if (!isGuest && !useNewAddressForm && selectedSavedAddress) {
      return {
        address_line_1: selectedSavedAddress.address_line_1,
        address_line_2: selectedSavedAddress.address_line_2,
        city: selectedSavedAddress.city,
        state: selectedSavedAddress.state,
        postal_code: selectedSavedAddress.postal_code,
        country: selectedSavedAddress.country || "India",
      };
    }

    return {
      address_line_1: composeStreetAddressLine1(
        delivery.house_number,
        delivery.street_area
      ),
      address_line_2: delivery.landmark.trim() || null,
      city: delivery.city.trim(),
      state: delivery.state.trim(),
      postal_code: delivery.postal_code.trim(),
      country: delivery.country.trim() || "India",
    };
  }, [delivery, isGuest, selectedSavedAddress, useNewAddressForm]);

  // Step 1 handler
  const handleContactFieldChange = (
    field: keyof CheckoutContactValues,
    value: string
  ) => {
    setContact((prev) => ({ ...prev, [field]: value }));
    setContactErrors((prev) =>
      prev[field] ? { ...prev, [field]: undefined } : prev
    );
    rotateIdempotencyIfIdle();
  };

  const handleContinueFromContact = () => {
    const parsed = checkoutContactStepSchema.safeParse(contact);
    if (!parsed.success) {
      const nextErrors: Partial<Record<keyof CheckoutContactValues, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof CheckoutContactValues | undefined;
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setContactErrors(nextErrors);
      return;
    }

    const phoneCheck = validateIndianMobileNumber(parsed.data.phone);
    setContact({
      full_name: parsed.data.full_name,
      phone: phoneCheck.valid ? phoneCheck.display : parsed.data.phone,
      email: parsed.data.email,
    });
    setContactErrors({});
    goToStep(2);
  };

  // Step 2 handlers
  const handleDeliveryFieldChange = (
    field: keyof CheckoutDeliveryValues,
    value: string
  ) => {
    setDelivery((prev) => ({ ...prev, [field]: value }));
    setDeliveryErrors((prev) =>
      prev[field] || prev.selection
        ? { ...prev, [field]: undefined, selection: undefined }
        : prev
    );
    rotateIdempotencyIfIdle();
  };

  const handleContinueFromDelivery = () => {
    if (!isGuest && addresses.length > 0 && !useNewAddressForm) {
      if (!selectedSavedAddress) {
        setDeliveryErrors({
          selection: "Please select a saved delivery address or enter a new one.",
        });
        return;
      }
      const savedPinCheck = validateIndianPinCode(selectedSavedAddress.postal_code);
      if (
        (selectedSavedAddress.country || "India").toLowerCase() === "india" &&
        !savedPinCheck.valid
      ) {
        setDeliveryErrors({
          selection:
            "This saved address has an incomplete PIN code. Please enter a new delivery address.",
        });
        return;
      }
      setDeliveryErrors({});
      goToStep(3);
      return;
    }

    const parsed = checkoutDeliveryStepSchema.safeParse(delivery);
    if (!parsed.success) {
      const nextErrors: Partial<
        Record<keyof CheckoutDeliveryValues | "selection", string>
      > = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof CheckoutDeliveryValues | undefined;
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setDeliveryErrors(nextErrors);
      return;
    }

    setDelivery({
      house_number: parsed.data.house_number,
      street_area: parsed.data.street_area,
      landmark: parsed.data.landmark,
      city: parsed.data.city,
      state: parsed.data.state,
      postal_code: parsed.data.postal_code.trim().replace(/\s+/g, ""),
      country: parsed.data.country,
    });
    setDeliveryErrors({});
    goToStep(3);
  };

  // Step 3 handler
  const handleContinueFromPayment = () => {
    if (noPaymentMethodsAvailable) {
      setPaymentStepError("No payment options are currently enabled for this order.");
      return;
    }
    if (paymentMethod === "cod") {
      if (!codSelectable) {
        setPaymentStepError(
          "Cash on Delivery is unavailable for this order total. Please select Online Payment."
        );
        return;
      }
      if (codSplit.requiresOnlineAdvance && !codSplit.isValid) {
        setPaymentStepError(
          codSplit.errorMessage ??
            `Cash on Delivery requires at least ${formatCurrency(codSplit.requiredMinAdvance, currency)} online advance.`
        );
        return;
      }
      if (codRequiresMissingGateway) {
        setPaymentStepError(
          "Online advance payment is temporarily unavailable right now."
        );
        return;
      }
    }

    setPaymentStepError(null);
    goToStep(4);
  };

  // Step 4 Coupon & Quantity handlers
  const validateCouponForItems = React.useCallback(
    async (code: string, currentItems: HydratedCartItem[]) => {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          ...(isGuest && contact.email.trim()
            ? { guest_email: contact.email.trim().toLowerCase() }
            : {}),
          items:
            isBuyNow || isGuest
              ? currentItems.map((i) => ({
                  variant_id: i.variant_id,
                  quantity: i.quantity,
                }))
              : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        valid?: boolean;
        coupon?: { code: string };
        discountAmount?: number;
        error?: string;
      };
      return { res, data };
    },
    [contact.email, isBuyNow, isGuest]
  );

  const handleApplyCoupon = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = couponInput.trim().toUpperCase();
    if (!code || validatingCoupon) return;

    setValidatingCoupon(true);
    setCouponError(null);

    try {
      const { res, data } = await validateCouponForItems(code, items);
      if (!res.ok || !data.valid || !data.coupon) {
        setCouponError(data.error ?? "This coupon code cannot be applied.");
        return;
      }
      setAppliedCoupon({
        code: data.coupon.code,
        discountAmount: Number(data.discountAmount ?? 0),
      });
      setCouponInput("");
      setCouponError(null);
      rotateIdempotencyIfIdle();
      toast({
        variant: "success",
        title: "Coupon applied",
        description: `Saved ${formatCurrency(Number(data.discountAmount ?? 0), currency)} on this order.`,
      });
    } catch {
      setCouponError("Could not validate coupon right now. Please try again.");
    } finally {
      setValidatingCoupon(false);
    }
  };

  const handleCheckoutItemQtyChange = (variantId: string, delta: number) => {
    if (submitting || !(isBuyNow || isGuest)) return;

    const updated = items.map((item) => {
      if (item.variant_id !== variantId) return item;
      const stockLimit =
        item.track_inventory && !item.continue_selling_out_of_stock
          ? Math.min(50, Math.max(1, item.stock_quantity))
          : 50;
      const nextQty = Math.min(stockLimit, Math.max(1, item.quantity + delta));
      return { ...item, quantity: nextQty };
    });

    setItems(updated);
    if (isGuest && !isBuyNow) {
      writeGuestCart(
        updated.map((item) => ({
          variant_id: item.variant_id,
          quantity: item.quantity,
        }))
      );
      void refreshCart();
    }

    if (appliedCoupon) {
      void validateCouponForItems(appliedCoupon.code, updated).then(({ res, data }) => {
        if (!res.ok || !data.valid || !data.coupon) {
          setAppliedCoupon(null);
          setCouponError(
            data.error ?? "Applied coupon was removed because order subtotal changed."
          );
        } else {
          setAppliedCoupon({
            code: data.coupon.code,
            discountAmount: Number(data.discountAmount ?? 0),
          });
        }
      });
    }

    rotateIdempotencyIfIdle();
  };

  const handleCheckUncertainPaymentStatus = async () => {
    if (!uncertainOrder || checkingPaymentStatus) return;
    setCheckingPaymentStatus(true);
    setCheckoutError(null);

    try {
      const res = await fetchWithTimeout(
        `/api/payments/razorpay/status?order_id=${encodeURIComponent(uncertainOrder.orderId)}`,
        { method: "GET", cache: "no-store" },
        15_000
      );
      const data = (await res.json().catch(() => ({}))) as {
        order_status?: string;
        payment_status?: string;
        error?: string;
      };

      if (!res.ok) {
        surfaceCheckoutError(
          data.error ??
            "Could not check your payment status yet. Please wait a moment and try again."
        );
        return;
      }

      if (
        data.payment_status === "paid" ||
        data.payment_status === "partially_paid"
      ) {
        await finalizePostOrderCart();
        setUncertainOrder(null);
        router.push(`/order-confirmation/${uncertainOrder.orderId}`);
        return;
      }

      if (
        data.order_status === "cancelled" ||
        data.payment_status === "failed"
      ) {
        setUncertainOrder(null);
        setIdempotencyKey(generateIdempotencyKey());
        surfaceCheckoutError(
          `Payment for order ${uncertainOrder.orderNumber} was not completed. Your cart and checkout details are intact — please try paying again.`
        );
        return;
      }

      surfaceCheckoutError(
        `Payment for order ${uncertainOrder.orderNumber} is still awaiting confirmation from Razorpay. Check again in a few seconds.`
      );
    } catch {
      surfaceCheckoutError(
        "Connection error while checking payment status. Please try again."
      );
    } finally {
      setCheckingPaymentStatus(false);
    }
  };

  // Final Order & Razorpay Checkout Placement
  const handlePlaceOrder = async () => {
    if (submittingRef.current) return;
    setCheckoutError(null);
    setUncertainOrder(null);

    if (hasUnavailableItems) {
      surfaceCheckoutError(
        "One or more items in your order are out of stock or exceed live availability. Please review the items above before paying."
      );
      return;
    }

    const contactCheck = checkoutContactStepSchema.safeParse(contact);
    if (!contactCheck.success) {
      goToStep(1);
      handleContinueFromContact();
      return;
    }

    const phoneValidation = validateIndianMobileNumber(contactCheck.data.phone);
    const normalizedPhone = phoneValidation.valid
      ? phoneValidation.normalized
      : contactCheck.data.phone;
    const normalizedEmail = contactCheck.data.email;

    const candidateShipping = {
      full_name: contactCheck.data.full_name,
      phone: normalizedPhone,
      address_line_1: resolvedDeliverySummary.address_line_1,
      address_line_2: resolvedDeliverySummary.address_line_2 ?? null,
      locality: !isGuest && !useNewAddressForm && selectedSavedAddress
        ? selectedSavedAddress.locality
        : null,
      city: resolvedDeliverySummary.city,
      state: resolvedDeliverySummary.state,
      postal_code: resolvedDeliverySummary.postal_code,
      country: resolvedDeliverySummary.country || "India",
    };

    const addressValidation = addressSchema.safeParse(candidateShipping);
    if (!addressValidation.success) {
      goToStep(2);
      surfaceCheckoutError(
        addressValidation.error.issues[0]?.message ??
          "Please verify your delivery address fields."
      );
      return;
    }

    if (noPaymentMethodsAvailable) {
      surfaceCheckoutError(
        "No payment options are currently available for this order."
      );
      return;
    }

    if (paymentMethod === "cod" && codSplit.requiresOnlineAdvance) {
      if (!codSplit.isValid) {
        surfaceCheckoutError(
          codSplit.errorMessage ??
            `Cash on Delivery requires at least ${formatCurrency(codSplit.requiredMinAdvance, currency)} online advance.`
        );
        return;
      }
      if (!razorpayConfigured) {
        surfaceCheckoutError(
          "Online advance payment is temporarily unavailable right now."
        );
        return;
      }
    }

    if (isGuest) {
      if (rememberOnDevice) {
        saveGuestProfileToDevice({
          email: normalizedEmail,
          full_name: candidateShipping.full_name,
          phone: contact.phone,
          address_line_1: candidateShipping.address_line_1,
          address_line_2: candidateShipping.address_line_2 ?? "",
          locality: "",
          city: candidateShipping.city,
          state: candidateShipping.state,
          postal_code: candidateShipping.postal_code,
          country: candidateShipping.country,
        });
      } else {
        saveGuestProfileToDevice(null);
      }
    } else if (useNewAddressForm && saveToAccount) {
      const addressFingerprint = JSON.stringify(candidateShipping);
      if (savedCustomAddressFingerprintRef.current !== addressFingerprint) {
        setSavingAddress(true);
        try {
          const addrRes = await fetchWithTimeout(
            "/api/addresses",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...candidateShipping,
                is_default: addresses.length === 0,
              }),
            },
            15_000
          );
          const addrData = (await addrRes.json().catch(() => ({}))) as {
            address?: Address;
            addresses?: Address[];
            error?: string;
          };
          if (addrRes.ok && addrData.address) {
            savedCustomAddressFingerprintRef.current = addressFingerprint;
            setAddresses(addrData.addresses ?? [addrData.address, ...addresses]);
            setSelectedAddressId(addrData.address.id);
            setUseNewAddressForm(false);
          }
        } catch {
          // Non-blocking: customer order proceeds with shipping snapshot even if saving profile entry fails
        } finally {
          setSavingAddress(false);
        }
      }
    }

    submittingRef.current = true;
    setPaymentStage("processing");

    const releaseBusyState = (nextKey = false) => {
      submittingRef.current = false;
      activeOrderIdRef.current = null;
      lastFailureRef.current = null;
      setPaymentStage("idle");
      if (nextKey) {
        setIdempotencyKey(generateIdempotencyKey());
      }
    };

    try {
      const res = await fetchWithTimeout(
        "/api/checkout",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            shipping_address: candidateShipping,
            ...(isGuest ? { guest_email: normalizedEmail } : {}),
            payment_method: paymentMethod,
            cod_advance_amount:
              paymentMethod === "cod" && codSplit.requiresOnlineAdvance
                ? codSplit.advanceAmount
                : null,
            coupon_code: appliedCoupon?.code ?? null,
            notes: notes.trim() || null,
            idempotency_key: idempotencyKey,
            items:
              isBuyNow || isGuest
                ? items.map((i) => ({
                    variant_id: i.variant_id,
                    quantity: i.quantity,
                  }))
                : undefined,
          }),
        },
        20_000
      );

      const data = (await res.json().catch(() => ({}))) as {
        order?: PlaceOrderRpcResult;
        already_paid?: boolean;
        code?: string;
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
        const isCancelledReplay = data.code === "ORDER_CANCELLED";
        surfaceCheckoutError(
          data.error ?? "We couldn't start your order right now. Please try again."
        );
        void refreshCart();
        releaseBusyState(isCancelledReplay);
        return;
      }

      const order = data.order;

      // Confirmed immediately (standard COD, zero-total coupon order, or already-paid replay)
      if (data.already_paid || !data.razorpay) {
        await finalizePostOrderCart();
        releaseBusyState(false);
        router.push(`/order-confirmation/${order.order_id}`);
        return;
      }

      if (!data.razorpay.gateway_order_id || !data.razorpay.key_id) {
        try {
          await fetchWithTimeout(
            "/api/payments/razorpay/fail",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                order_id: order.order_id,
                reason: "Unable to initialize online payment session.",
              }),
            },
            10_000
          );
        } catch {
          // Best-effort cleanup
        }
        surfaceCheckoutError(
          "We could not initialize online payment. Please try again."
        );
        releaseBusyState(true);
        return;
      }

      activeOrderIdRef.current = order.order_id;
      lastFailureRef.current = null;
      setPaymentStage("opening_gateway");

      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded || !window.Razorpay) {
        try {
          await fetchWithTimeout(
            "/api/payments/razorpay/fail",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                order_id: order.order_id,
                reason: "Payment gateway failed to load.",
              }),
            },
            10_000
          );
        } catch {
          // Best-effort cleanup
        }
        surfaceCheckoutError(
          "We could not open the secure payment window. Please check your connection or script blockers and try again."
        );
        releaseBusyState(true);
        return;
      }

      let handledTerminal = false;
      const reportDismissalOrFailure = async (
        reason: string,
        paymentId?: string
      ) => {
        if (handledTerminal) return;
        handledTerminal = true;

        let cancelledSafely = false;
        try {
          const failRes = await fetchWithTimeout(
            "/api/payments/razorpay/fail",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                order_id: order.order_id,
                gateway_payment_id: paymentId ?? null,
                reason,
              }),
            },
            12_000
          );
          const failData = (await failRes.json().catch(() => ({}))) as {
            recovered_paid?: boolean;
          };

          if (failRes.ok && failData.recovered_paid) {
            await finalizePostOrderCart();
            releaseBusyState(false);
            router.push(`/order-confirmation/${order.order_id}`);
            return;
          }
          cancelledSafely = failRes.ok;
        } catch {
          // Keep current idempotency key so server reconciles safely on retry
        }

        surfaceCheckoutError(reason);
        releaseBusyState(cancelledSafely);
      };

      const prefillEmail = normalizedEmail || userEmail;
      const prefillContact = formatPhoneForRazorpay(normalizedPhone);

      try {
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
            name: candidateShipping.full_name,
            ...(prefillEmail ? { email: prefillEmail } : {}),
            ...(prefillContact ? { contact: prefillContact } : {}),
          },
          theme: {
            color: settings.accent_color || "#1D4ED8",
          },
          modal: {
            ondismiss: () => {
              const recordedFailure = lastFailureRef.current;
              const message = recordedFailure?.reason
                ? `${recordedFailure.reason} Your cart and checkout details are saved — click Pay to retry.`
                : "Payment was cancelled before completion. Your cart and details are preserved — click Pay when ready.";
              void reportDismissalOrFailure(message, recordedFailure?.paymentId);
            },
          },
          handler: async (response) => {
            handledTerminal = true;
            setPaymentStage("verifying");

            try {
              const verifyRes = await fetchWithTimeout(
                "/api/payments/razorpay/verify",
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    order_id: order.order_id,
                    razorpay_order_id: response.razorpay_order_id,
                    razorpay_payment_id: response.razorpay_payment_id,
                    razorpay_signature: response.razorpay_signature,
                  }),
                },
                20_000
              );

              const verifyData = (await verifyRes.json().catch(() => ({}))) as {
                verified?: boolean;
                needs_refund?: boolean;
                error?: string;
              };

              if (!verifyRes.ok || !verifyData.verified) {
                if (!verifyData.needs_refund) {
                  setUncertainOrder({
                    orderId: order.order_id,
                    orderNumber: order.order_number,
                  });
                }
                surfaceCheckoutError(
                  verifyData.error ??
                    `We couldn't confirm your payment for order ${order.order_number} yet. Please check your order status before trying again.`
                );
                releaseBusyState(Boolean(verifyData.needs_refund));
                return;
              }

              await finalizePostOrderCart();
              releaseBusyState(false);
              router.push(`/order-confirmation/${order.order_id}`);
            } catch {
              setUncertainOrder({
                orderId: order.order_id,
                orderNumber: order.order_number,
              });
              surfaceCheckoutError(
                `We couldn't confirm your payment for order ${order.order_number} yet due to a connection timeout. Please click Check Payment Status before retrying.`
              );
              releaseBusyState(false);
            }
          },
        });

        rzp.on("payment.failed", (failedEvent) => {
          lastFailureRef.current = {
            reason:
              failedEvent.error?.description ||
              "Your payment attempt was declined.",
            paymentId: failedEvent.error?.metadata?.payment_id,
          };
        });

        setPaymentStage("awaiting_gateway");
        rzp.open();
      } catch {
        await reportDismissalOrFailure(
          "Unable to launch the secure payment window. Please allow popups for this site and try again."
        );
      }
    } catch (err) {
      const isAbort = err instanceof Error && err.name === "AbortError";
      surfaceCheckoutError(
        isAbort
          ? "We couldn't complete your request in time. Please try again."
          : "Network issue while connecting to checkout. Please try again."
      );
      releaseBusyState(false);
    }
  };

  if (syncingGuestCart) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-border-subtle bg-bg-primary p-8 text-center text-sm text-ink-secondary">
        Preparing your bag for checkout...
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingBag className="h-6 w-6" />}
        title={
          buyNowUnavailable
            ? "Selected item is currently unavailable"
            : "Your checkout bag is empty"
        }
        description={
          buyNowUnavailable
            ? "This item is no longer available or is out of stock. Explore other pieces in the store."
            : "Add items to your bag before checking out."
        }
        action={
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/shop"
              className={buttonVariants({ variant: "primary", size: "md" })}
            >
              Browse Shop
            </Link>
            {!buyNowUnavailable ? (
              <Link
                href="/cart"
                className={buttonVariants({ variant: "outline", size: "md" })}
              >
                View Cart
              </Link>
            ) : null}
          </div>
        }
      />
    );
  }

  return (
    <div ref={topAnchorRef} className="space-y-5 sm:space-y-6">
      <div className={step === 4 ? "mx-auto max-w-5xl" : "mx-auto max-w-2xl"}>
        <CheckoutStepper
          currentStep={step}
          maxReachedStep={maxReachedStep}
          disabled={submitting}
          onSelectStep={(targetStep) => {
            if (targetStep < step && !submitting) {
              goToStep(targetStep);
            }
          }}
        />
      </div>

      {step === 1 ? (
        <div className="mx-auto max-w-2xl">
          <StepContact
            values={contact}
            errors={contactErrors}
            isGuest={isGuest}
            isBuyNow={isBuyNow}
            itemCount={totalQuantity}
            submitting={submitting}
            onChange={handleContactFieldChange}
            onContinue={handleContinueFromContact}
          />
        </div>
      ) : null}

      {step === 2 ? (
        <div className="mx-auto max-w-2xl">
          <StepDelivery
            contact={contact}
            addresses={addresses}
            selectedAddressId={selectedAddressId}
            useNewAddressForm={useNewAddressForm}
            values={delivery}
            errors={deliveryErrors}
            isGuest={isGuest}
            saveToAccount={saveToAccount}
            rememberOnDevice={rememberOnDevice}
            submitting={submitting}
            onSelectSavedAddress={(id) => {
              setSelectedAddressId(id);
              setUseNewAddressForm(false);
              setDeliveryErrors({});
              rotateIdempotencyIfIdle();
            }}
            onToggleNewAddressForm={(useNew) => {
              setUseNewAddressForm(useNew);
              setDeliveryErrors({});
              rotateIdempotencyIfIdle();
            }}
            onChangeField={handleDeliveryFieldChange}
            onToggleSaveToAccount={setSaveToAccount}
            onToggleRememberOnDevice={setRememberOnDevice}
            onBack={() => goToStep(1)}
            onEditContact={() => goToStep(1)}
            onContinue={handleContinueFromDelivery}
          />
        </div>
      ) : null}

      {step === 3 ? (
        <div className="mx-auto max-w-2xl">
          <StepPayment
            currency={currency}
            orderTotal={totals.totalAmount}
            onlinePaymentAvailable={onlinePaymentAvailable}
            codEnabled={codEnabled}
            codOverLimit={codOverLimit}
            codMax={codMax ?? null}
            codSelectable={codSelectable}
            codSplit={codSplit}
            codAdvanceInput={codAdvanceInput}
            codAdvanceQuickPicks={codAdvanceQuickPicks}
            codRequiresMissingGateway={codRequiresMissingGateway}
            noPaymentMethodsAvailable={noPaymentMethodsAvailable}
            paymentMethod={paymentMethod}
            notes={notes}
            errorMessage={paymentStepError}
            submitting={submitting}
            onSelectMethod={(method) => {
              setPaymentMethod(method);
              setPaymentStepError(null);
              rotateIdempotencyIfIdle();
            }}
            onChangeCodAdvance={(val) => {
              setCodAdvanceInput(val);
              setPaymentStepError(null);
              rotateIdempotencyIfIdle();
            }}
            onChangeNotes={(val) => {
              setNotes(val);
              rotateIdempotencyIfIdle();
            }}
            onBack={() => goToStep(2)}
            onContinue={handleContinueFromPayment}
          />
        </div>
      ) : null}

      {step === 4 ? (
        <div className="mx-auto max-w-5xl">
          <StepSummary
            contact={contact}
            deliverySummary={resolvedDeliverySummary}
            paymentMethod={paymentMethod}
            codSplit={codSplit}
            codSelectable={codSelectable}
            notes={notes}
            items={items}
            canAdjustQuantities={isBuyNow || isGuest}
            hasUnavailableItems={hasUnavailableItems}
            settings={settings}
            totals={totals}
            currency={currency}
            couponInput={couponInput}
            appliedCoupon={appliedCoupon}
            couponError={couponError}
            validatingCoupon={validatingCoupon}
            paymentStage={paymentStage}
            submitting={submitting}
            savingAddress={savingAddress}
            noPaymentMethodsAvailable={noPaymentMethodsAvailable}
            codRequiresMissingGateway={codRequiresMissingGateway}
            checkoutError={checkoutError}
            uncertainOrder={uncertainOrder}
            checkingPaymentStatus={checkingPaymentStatus}
            errorAnchorRef={errorAnchorRef}
            payActionRef={payActionRef}
            onEditStep={(target) => {
              if (!submitting) goToStep(target);
            }}
            onQuantityChange={handleCheckoutItemQtyChange}
            onChangeCouponInput={(value) => {
              setCouponInput(value);
              if (couponError) setCouponError(null);
            }}
            onApplyCoupon={handleApplyCoupon}
            onRemoveCoupon={() => {
              setAppliedCoupon(null);
              rotateIdempotencyIfIdle();
            }}
            onCheckPaymentStatus={handleCheckUncertainPaymentStatus}
            onBack={() => goToStep(3)}
            onPayNow={() => void handlePlaceOrder()}
          />
        </div>
      ) : null}
    </div>
  );
}
