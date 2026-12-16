import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatCurrency, type StoreSettings } from "@spread/shared";
import { getStoreSettings } from "@/lib/storefront-data";

export const revalidate = 60;
export const dynamicParams = false;

export function generateStaticParams(): Array<{ slug: string }> {
  return [
    { slug: "privacy" },
    { slug: "terms" },
    { slug: "shipping" },
    { slug: "cancellations" },
  ];
}

type PolicySlug = "privacy" | "terms" | "shipping" | "cancellations";

const POLICY_META: Record<
  PolicySlug,
  {
    title: string;
    subtitle: string;
    getBody: (settings: StoreSettings) => string;
  }
> = {
  privacy: {
    title: "Privacy Policy",
    subtitle: "How we collect, protect, and use your information.",
    getBody: (s) =>
      s.privacy_policy ||
      `${s.store_name || "Famous Fashion Hub"} collects only the information necessary to process your orders, deliver products, and provide account support. We never sell your personal information to third parties.`,
  },
  terms: {
    title: "Terms & Conditions",
    subtitle: "Terms governing purchases and use of the Famous Fashion Hub storefront.",
    getBody: (s) =>
      s.terms_and_conditions ||
      `All product prices, stock availability, and order totals on ${
        s.store_name || "Famous Fashion Hub"
      } are verified server-side at the time of checkout. By placing an order, you agree to provide accurate delivery and contact information.`,
  },
  shipping: {
    title: "Shipping Policy",
    subtitle: "Delivery charges, thresholds, and dispatch timelines.",
    getBody: (s) =>
      s.shipping_policy ||
      `Standard shipping is ${formatCurrency(s.shipping_charge, s.currency)}${
        s.free_shipping_threshold > 0
          ? `, and orders above ${formatCurrency(
              s.free_shipping_threshold,
              s.currency
            )} qualify for complimentary free shipping`
          : ""
      }.${
        s.expected_delivery_text
          ? ` Estimated delivery timeline: ${s.expected_delivery_text}.`
          : ""
      }`,
  },
  cancellations: {
    title: "Cancellation Policy",
    subtitle: "Self-service cancellations before fulfillment begins.",
    getBody: (s) =>
      s.cancellation_policy?.trim() ||
      "Orders may be cancelled directly from your account while their status is Pending or Confirmed, before fulfillment begins. For any assistance with an active order, please contact our support team with your order number.",
  },
};

function isPolicySlug(slug: string): slug is PolicySlug {
  return slug in POLICY_META;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (!isPolicySlug(slug)) {
    return { title: "Policy Not Found" };
  }
  return {
    title: POLICY_META[slug].title,
    description: POLICY_META[slug].subtitle,
    alternates: { canonical: `/policies/${slug}` },
  };
}

export default async function PolicyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!isPolicySlug(slug)) {
    notFound();
  }

  const settings = await getStoreSettings();
  const meta = POLICY_META[slug];
  const content = meta.getBody(settings);

  return (
    <div className="spread-container max-w-3xl py-12 lg:py-16">
      <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-accent">
        Store Policy
      </p>
      <h1 className="mt-2 font-display spread-balance text-3xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-4xl">
        {meta.title}
      </h1>
      <p className="mt-2 text-sm text-ink-secondary">{meta.subtitle}</p>

      <div className="mt-8 border-t border-border-subtle pt-8 text-sm leading-7 text-ink-secondary whitespace-pre-line">
        {content}
      </div>

      <div className="mt-12 flex flex-wrap gap-4 border-t border-border-subtle pt-6 text-xs text-ink-secondary">
        {(Object.keys(POLICY_META) as PolicySlug[]).map((key) => (
          <Link
            key={key}
            href={`/policies/${key}`}
            className={
              key === slug
                ? "font-semibold text-ink-primary"
                : "hover:text-ink-primary"
            }
          >
            {POLICY_META[key].title}
          </Link>
        ))}
      </div>
    </div>
  );
}
