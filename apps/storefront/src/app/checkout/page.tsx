import type { Metadata } from "next";
import Link from "next/link";
import {
  formatPhoneForDisplay,
  isRazorpayConfigured,
  isSupabaseConfigured,
} from "@spread/shared";
import { Alert, buttonVariants } from "@spread/ui";
import { CheckoutClient } from "@/components/checkout-client";
import {
  getStoreSettings,
  getUserAddresses,
  getUserCart,
  getUserProfile,
  hydrateVariantsForCart,
} from "@/lib/storefront-data";
import {
  getCurrentUser,
  getPublicSupabaseClient,
  getRequestSupabaseClient,
} from "@/lib/supabase-helpers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Checkout",
  description:
    "Complete your Famous Fashion Hub order with verified live pricing and secure payment.",
  robots: { index: false, follow: false },
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isSupabaseConfigured()) {
    return (
      <div className="spread-container py-14">
        <Alert
          variant="info"
          title="Checkout requires Supabase configuration"
          description="Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable server-backed checkout."
          action={
            <Link href="/" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Back to Home
            </Link>
          }
        />
      </div>
    );
  }

  const sp = await searchParams;
  const rawBuyNow = Array.isArray(sp.buyNow) ? sp.buyNow[0] : sp.buyNow;

  // Parse optional ?buyNow=<variantId>:<qty> upfront so we skip fetching the
  // full user cart when checking out a single Buy Now item.
  let buyNowTarget: { variantId: string; quantity: number } | null = null;
  if (rawBuyNow) {
    const [variantId, rawQty] = rawBuyNow.split(":");
    const qty = Math.min(50, Math.max(1, Number.parseInt(rawQty ?? "1", 10) || 1));
    if (variantId && UUID_REGEX.test(variantId.trim())) {
      buyNowTarget = { variantId: variantId.trim(), quantity: qty };
    }
  }

  const user = await getCurrentUser();
  const isGuest = !user;

  const [settings, profile, addresses, supabase, cartItems] = await Promise.all([
    getStoreSettings(),
    user ? getUserProfile(user.id) : Promise.resolve(null),
    user ? getUserAddresses(user.id) : Promise.resolve([]),
    user ? getRequestSupabaseClient() : Promise.resolve(getPublicSupabaseClient()),
    user && !buyNowTarget ? getUserCart(user.id) : Promise.resolve([]),
  ]);

  let isBuyNow = false;
  let buyNowUnavailable = false;
  let items = cartItems;

  if (buyNowTarget && supabase) {
    const hydratedBuyNow = await hydrateVariantsForCart(supabase, [
      { variant_id: buyNowTarget.variantId, quantity: buyNowTarget.quantity },
    ]);
    isBuyNow = true;
    if (hydratedBuyNow.length > 0) {
      items = hydratedBuyNow;
    } else {
      items = [];
      buyNowUnavailable = true;
    }
  }

  // Strictly check BOTH store_settings AND server-side Razorpay credentials
  const razorpayConfigured = isRazorpayConfigured();
  const onlinePaymentAvailable =
    Boolean(settings.payment_settings.online_enabled) &&
    Boolean(settings.payment_settings.razorpay_enabled) &&
    razorpayConfigured;

  return (
    <div className="spread-container py-10 lg:py-12">
      <div className="mb-8 border-b border-border-subtle pb-5">
        <h1 className="font-display spread-balance text-3xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-[34px]">
          Checkout
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          {isBuyNow
            ? "Express Buy Now checkout with live stock verification — no account required."
            : "Verify delivery details, apply coupons, and complete your order securely."}
        </p>
      </div>

      <CheckoutClient
        items={items}
        isBuyNow={isBuyNow}
        isGuest={isGuest}
        buyNowUnavailable={buyNowUnavailable}
        initialAddresses={addresses}
        userEmail={profile?.email || user?.email || ""}
        userName={profile?.full_name || ""}
        userPhone={formatPhoneForDisplay(profile?.phone || user?.phone || "")}
        settings={settings}
        onlinePaymentAvailable={onlinePaymentAvailable}
        razorpayConfigured={razorpayConfigured}
      />
    </div>
  );
}
