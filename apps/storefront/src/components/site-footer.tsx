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
    <footer className="border-t border-border-subtle bg-bg-secondary">
      <div className="spread-container py-12 sm:py-14 lg:py-16">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-8">
          {/* Brand Column */}
          <div className="space-y-4 lg:col-span-4">
            <Link href="/" className="inline-flex items-center" aria-label={storeName}>
              <BrandLogo size="md" />
            </Link>
            <p className="max-w-xs text-sm leading-relaxed text-ink-secondary">
              {settings.description || "Everything you love. One place."}
            </p>
            <div className="space-y-2.5 pt-1 text-sm text-ink-secondary">
              {settings.contact_email ? (
                <a
                  href={`mailto:${settings.contact_email}`}
                  className="flex items-center gap-2.5 transition-colors hover:text-ink-primary"
                >
                  <Mail className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                  <span className="break-all">{settings.contact_email}</span>
                </a>
              ) : null}
              {settings.contact_phone ? (
                <a
                  href={`tel:${settings.contact_phone}`}
                  className="flex items-center gap-2.5 transition-colors hover:text-ink-primary"
                >
                  <Phone className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                  <span>{settings.contact_phone}</span>
                </a>
              ) : null}
              {settings.business_address ? (
                <p className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                  <span>{settings.business_address}</span>
                </p>
              ) : null}
            </div>
          </div>

          {/* Navigation Columns — balanced 2-col grid on mobile, 8-col span on desktop */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-8">
            {/* Shop Links */}
            <div>
              <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-ink-primary">
                Shop
              </h2>
              <ul className="mt-4 space-y-2.5 text-sm text-ink-secondary">
                <li>
                  <Link href="/shop" className="transition-colors hover:text-ink-primary">
                    All Products
                  </Link>
                </li>
                <li>
                  <Link href="/shop?sort=newest" className="transition-colors hover:text-ink-primary">
                    New Arrivals
                  </Link>
                </li>
                <li>
                  <Link
                    href="/shop?bestseller=true"
                    className="transition-colors hover:text-ink-primary"
                  >
                    Bestsellers
                  </Link>
                </li>
                <li>
                  <Link
                    href="/shop?featured=true"
                    className="transition-colors hover:text-ink-primary"
                  >
                    Featured Collection
                  </Link>
                </li>
                {categories.slice(0, 4).map((cat) => (
                  <li key={cat.id}>
                    <Link
                      href={`/category/${cat.slug}`}
                      className="transition-colors hover:text-ink-primary"
                    >
                      {cat.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Customer Care */}
            <div>
              <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-ink-primary">
                Customer Care
              </h2>
              <ul className="mt-4 space-y-2.5 text-sm text-ink-secondary">
                <li>
                  <Link href="/account" className="transition-colors hover:text-ink-primary">
                    My Account
                  </Link>
                </li>
                <li>
                  <Link href="/account/orders" className="transition-colors hover:text-ink-primary">
                    Track Orders
                  </Link>
                </li>
                <li>
                  <Link href="/account/wishlist" className="transition-colors hover:text-ink-primary">
                    Wishlist
                  </Link>
                </li>
                <li>
                  <Link href="/about" className="transition-colors hover:text-ink-primary">
                    About Us
                  </Link>
                </li>
                <li>
                  <Link href="/faq" className="transition-colors hover:text-ink-primary">
                    FAQ
                  </Link>
                </li>
                <li>
                  <Link href="/contact" className="transition-colors hover:text-ink-primary">
                    Contact Us
                  </Link>
                </li>
              </ul>
            </div>

            {/* Policies & Social */}
            <div className="col-span-2 sm:col-span-1">
              <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-ink-primary">
                Policies
              </h2>
              <ul className="mt-4 space-y-2.5 text-sm text-ink-secondary">
                <li>
                  <Link
                    href="/policies/shipping"
                    className="transition-colors hover:text-ink-primary"
                  >
                    Shipping Policy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/policies/returns"
                    className="transition-colors hover:text-ink-primary"
                  >
                    Returns &amp; Cancellations
                  </Link>
                </li>
                <li>
                  <Link
                    href="/policies/privacy"
                    className="transition-colors hover:text-ink-primary"
                  >
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/policies/terms" className="transition-colors hover:text-ink-primary">
                    Terms &amp; Conditions
                  </Link>
                </li>
              </ul>

              {socialEntries.length > 0 ? (
                <div className="mt-6">
                  <h4 className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-ink-primary">
                    Connect
                  </h4>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                    {socialEntries.map(([key, safeUrl]) => (
                      <a
                        key={key}
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary transition-colors hover:text-ink-primary"
                      >
                        {SOCIAL_LABELS[key] ?? key}
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-border-subtle pt-6 text-xs text-ink-secondary sm:flex-row">
          <p>
            &copy; {year} {storeName}. All rights reserved.
          </p>
          <p>Everything you love. One place.</p>
        </div>
      </div>
    </footer>
  );
}
