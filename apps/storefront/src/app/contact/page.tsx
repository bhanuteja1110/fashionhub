import type { Metadata } from "next";
import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";
import { getStoreSettings } from "@/lib/storefront-data";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Contact Us",
  description: "Reach out to Famous Fashion Hub customer care for order or product inquiries.",
  alternates: { canonical: "/contact" },
};

export default async function ContactPage() {
  const settings = await getStoreSettings();
  const storeName = settings.store_name || "Famous Fashion Hub";

  return (
    <div className="spread-container max-w-4xl py-12 lg:py-16">
      <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-accent">
        Customer Support
      </p>
      <h1 className="mt-2 font-display spread-balance text-3xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-4xl">
        Contact {storeName}
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-secondary sm:text-base">
        Questions about sizing, live order status, or shipping? Reach our support team directly using the contact channels below.
      </p>

      <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-3">
        <div className="rounded-lg border border-border-subtle bg-bg-primary p-6 shadow-subtle">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-bg-secondary text-accent">
            <Mail className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-sm font-semibold text-ink-primary">
            Email Support
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Direct assistance for orders and product questions.
          </p>
          {settings.contact_email ? (
            <a
              href={`mailto:${settings.contact_email}`}
              className="mt-3 block break-all text-sm font-medium text-accent hover:text-accent-hover"
            >
              {settings.contact_email}
            </a>
          ) : null}
        </div>

        <div className="rounded-lg border border-border-subtle bg-bg-primary p-6 shadow-subtle">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-bg-secondary text-accent">
            <Phone className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-sm font-semibold text-ink-primary">Phone</h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Speak with our store team during business hours.
          </p>
          {settings.contact_phone ? (
            <a
              href={`tel:${settings.contact_phone}`}
              className="mt-3 block text-sm font-medium text-accent hover:text-accent-hover"
            >
              {settings.contact_phone}
            </a>
          ) : null}
        </div>

        <div className="rounded-lg border border-border-subtle bg-bg-primary p-6 shadow-subtle">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-bg-secondary text-accent">
            <MapPin className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-sm font-semibold text-ink-primary">Address</h2>
          <p className="mt-1 text-xs text-ink-secondary">Registered business address.</p>
          <p className="mt-3 text-sm text-ink-primary">
            {settings.business_address || "Available upon request via email support."}
          </p>
        </div>
      </div>

      <div className="mt-10 rounded-lg border border-border-subtle bg-bg-secondary p-6">
        <h2 className="font-display text-sm font-semibold text-ink-primary">
          Helpful Quick Links
        </h2>
        <div className="mt-3 flex flex-wrap gap-4 text-sm">
          <Link href="/account/orders" className="font-medium text-accent hover:underline">
            Track My Orders
          </Link>
          <Link href="/faq" className="font-medium text-accent hover:underline">
            Frequently Asked Questions
          </Link>
          <Link href="/policies/shipping" className="font-medium text-accent hover:underline">
            Shipping Policy
          </Link>
          <Link href="/policies/cancellations" className="font-medium text-accent hover:underline">
            Cancellation Policy
          </Link>
        </div>
      </div>
    </div>
  );
}
