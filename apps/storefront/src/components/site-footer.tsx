import Link from "next/link";
import { ArrowUpRight, Mail, MapPin, Phone } from "lucide-react";
import type { StoreSettings } from "@spread/shared";
import { BrandLogo } from "@spread/ui";
import { sanitizeExternalUrl } from "@/lib/storefront-data";
import type { CategoryWithCount } from "@/lib/types";

export interface SiteFooterProps {
  settings: StoreSettings;
  categories: CategoryWithCount[];
}

const SOCIAL_LABELS: Record<string, string> = {
  instagram: "Instagram",
  twitter: "X / Twitter",
  facebook: "Facebook",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  pinterest: "Pinterest",
};

export function SiteFooter({ settings, categories }: SiteFooterProps) {
  const socialEntries = Object.entries(settings.social_links ?? {})
    .map(([key, rawUrl]) => [key, sanitizeExternalUrl(rawUrl)] as const)
    .filter((entry): entry is readonly [string, string] => Boolean(entry[1]));

  const year = new Date().getFullYear();
  const storeName = settings.store_name || "Famous Fashion Hub";

  return (
    <footer className="relative overflow-hidden border-t-2 border-[#1E40AF] bg-gradient-to-b from-[#1642B5] via-[#123596] to-[#0C256B] text-white">
      {/* Subtle architectural blueprint line sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      <div className="spread-container relative py-12 sm:py-14 lg:py-16">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-8">
          {/* Brand Column */}
          <div className="space-y-4 lg:col-span-4">
            <Link href="/" className="inline-flex items-center" aria-label={storeName}>
              <BrandLogo size="md" inverted />
            </Link>
            <p className="max-w-xs text-sm leading-relaxed text-[#DBEAFE]/90">
              {settings.description || "Everything you love. One place."}
            </p>
            <div className="space-y-2.5 pt-1 text-sm text-[#DBEAFE]/90">
              {settings.contact_email ? (
                <a
                  href={`mailto:${settings.contact_email}`}
                  className="flex items-center gap-2.5 transition-colors hover:text-white"
                >
                  <Mail className="h-4 w-4 shrink-0 text-[#93C5FD]" aria-hidden="true" />
                  <span className="break-all">{settings.contact_email}</span>
                </a>
              ) : null}
              {settings.contact_phone ? (
                <a
                  href={`tel:${settings.contact_phone}`}
                  className="flex items-center gap-2.5 transition-colors hover:text-white"
                >
                  <Phone className="h-4 w-4 shrink-0 text-[#93C5FD]" aria-hidden="true" />
                  <span>{settings.contact_phone}</span>
                </a>
              ) : null}
              {settings.business_address ? (
                <p className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#93C5FD]" aria-hidden="true" />
                  <span>{settings.business_address}</span>
                </p>
              ) : null}
            </div>

            {socialEntries.length > 0 ? (
              <div className="flex flex-wrap gap-2 pt-2">
                {socialEntries.map(([key, safeUrl]) => (
                  <a
                    key={key}
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-white transition-colors hover:border-white/40 hover:bg-white/20"
                  >
                    {SOCIAL_LABELS[key] ?? key}
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </a>
                ))}
              </div>
            ) : null}
          </div>

          {/* Perfectly balanced 3 navigation columns */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-8">
            {/* Shop Links */}
            <div>
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#93C5FD]">
                Shop
              </h2>
              <ul className="mt-4 space-y-2.5 text-sm text-[#E0EBFF]">
                <li>
                  <Link href="/shop" className="transition-colors hover:text-white">
                    All Products
                  </Link>
                </li>
                <li>
                  <Link href="/shop?sort=newest" className="transition-colors hover:text-white">
                    New Arrivals
                  </Link>
                </li>
                <li>
                  <Link
                    href="/shop?bestseller=true"
                    className="transition-colors hover:text-white"
                  >
                    Bestsellers
                  </Link>
                </li>
                <li>
                  <Link
                    href="/shop?featured=true"
                    className="transition-colors hover:text-white"
                  >
                    Featured Collection
                  </Link>
                </li>
                {categories.slice(0, 4).map((cat) => (
                  <li key={cat.id}>
                    <Link
                      href={`/category/${cat.slug}`}
                      className="transition-colors hover:text-white"
                    >
                      {cat.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Customer Care */}
            <div>
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#93C5FD]">
                Customer Care
              </h2>
              <ul className="mt-4 space-y-2.5 text-sm text-[#E0EBFF]">
                <li>
                  <Link href="/account" className="transition-colors hover:text-white">
                    My Account
                  </Link>
                </li>
                <li>
                  <Link href="/account/orders" className="transition-colors hover:text-white">
                    Track Orders
                  </Link>
                </li>
                <li>
                  <Link href="/account/wishlist" className="transition-colors hover:text-white">
                    Wishlist
                  </Link>
                </li>
                <li>
                  <Link href="/about" className="transition-colors hover:text-white">
                    About Us
                  </Link>
                </li>
                <li>
                  <Link href="/faq" className="transition-colors hover:text-white">
                    FAQ
                  </Link>
                </li>
                <li>
                  <Link href="/contact" className="transition-colors hover:text-white">
                    Contact Us
                  </Link>
                </li>
              </ul>
            </div>

            {/* Policies */}
            <div className="col-span-2 sm:col-span-1">
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#93C5FD]">
                Policies
              </h2>
              <ul className="mt-4 space-y-2.5 text-sm text-[#E0EBFF]">
                <li>
                  <Link
                    href="/policies/shipping"
                    className="transition-colors hover:text-white"
                  >
                    Shipping Policy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/policies/cancellations"
                    className="transition-colors hover:text-white"
                  >
                    Cancellation Policy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/policies/privacy"
                    className="transition-colors hover:text-white"
                  >
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/policies/terms"
                    className="transition-colors hover:text-white"
                  >
                    Terms &amp; Conditions
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-white/15 pt-6 text-xs text-[#BFDBFE] sm:flex-row md:pr-24">
          <p>
            &copy; {year} {storeName}. All rights reserved.
          </p>
          <a
            href="https://aspread.pro"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Designed and developed by ASPREAD (opens aspread.pro in a new tab)"
            className="group inline-flex items-center gap-1.5 text-xs text-[#DBEAFE]/90 transition-colors hover:text-white"
          >
            <span>Designed and developed by</span>
            <span className="inline-flex items-baseline font-display text-[13px] font-bold tracking-[0.08em] text-white transition-opacity group-hover:opacity-95">
              <svg
                viewBox="0 0 24 20"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="mr-[0.5px] inline-block h-[12px] w-[14px] shrink-0 translate-y-[1px]"
                aria-hidden="true"
              >
                <path
                  d="M11.6 1.5L3.4 18.5H6.5L11.6 7.5L16.7 18.5H19.8L11.6 1.5Z"
                  fill="currentColor"
                />
                <path
                  d="M4.2 18.2C6.8 13.4 11.4 10.2 19.6 9.3C14 11.4 9.7 14.3 6.8 18.5H4.2Z"
                  fill="#F05A28"
                />
              </svg>
              <span className="sr-only">A</span>
              <span>SPREAD</span>
            </span>
          </a>
          <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#DBEAFE]/90">
            Everything you love. One place.
          </p>
        </div>
      </div>
    </footer>
  );
}
