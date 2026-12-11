"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  Heart,
  Menu,
  Search,
  ShoppingBag,
  User,
} from "lucide-react";
import type { StoreSettings } from "@spread/shared";
import { BrandLogo, cn, Drawer } from "@spread/ui";
import type { CategoryWithCount } from "@/lib/types";
import { useCartWishlist } from "./cart-wishlist-provider";
import { SearchModal } from "./search-modal";

export interface SiteHeaderProps {
  settings: StoreSettings;
  categories: CategoryWithCount[];
}

export function SiteHeader({ settings, categories }: SiteHeaderProps) {
  const pathname = usePathname();
  const { cartCount, wishlistIds, isAuthenticated } = useCartWishlist();
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [categoriesOpen, setCategoriesOpen] = React.useState(false);
  const dropdownRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setCategoriesOpen(false);
    setMobileMenuOpen(false);
  }, [pathname]);

  React.useEffect(() => {
    if (!categoriesOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setCategoriesOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCategoriesOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [categoriesOpen]);

  const navLinkClass = (active: boolean) =>
    cn(
      "text-sm font-medium transition-colors",
      active ? "text-ink-primary" : "text-ink-secondary hover:text-ink-primary"
    );

  return (
    <>
      {settings.announcement_text ? (
        <div className="bg-[#111318] px-4 py-2 text-center text-xs font-medium tracking-[0.02em] text-white">
          <div className="spread-container">{settings.announcement_text}</div>
        </div>
      ) : null}

      <header className="sticky top-0 z-40 border-b border-border-subtle bg-bg-primary/95 backdrop-blur-sm">
        <div className="spread-container flex h-16 items-center justify-between gap-4">
          {/* Left: Mobile menu toggle + Brand Logo */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-primary transition-colors hover:bg-bg-secondary lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <Link href="/" className="inline-flex items-center" aria-label={settings.store_name || "SPREAD"}>
              <BrandLogo size="md" />
            </Link>
          </div>

          {/* Center: Desktop horizontal navigation */}
          <nav aria-label="Main navigation" className="hidden items-center gap-7 lg:flex">
            <Link href="/" className={navLinkClass(pathname === "/")}>
              Home
            </Link>
            <Link href="/shop" className={navLinkClass(pathname === "/shop")}>
              Shop
            </Link>

            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setCategoriesOpen((prev) => !prev)}
                aria-expanded={categoriesOpen}
                aria-haspopup="menu"
                className={cn(
                  "inline-flex items-center gap-1 text-sm font-medium transition-colors",
                  pathname.startsWith("/category") || categoriesOpen
                    ? "text-ink-primary"
                    : "text-ink-secondary hover:text-ink-primary"
                )}
              >
                Categories
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-150",
                    categoriesOpen && "rotate-180"
                  )}
                  aria-hidden="true"
                />
              </button>

              {categoriesOpen ? (
                <div
                  role="menu"
                  className="absolute left-0 top-full mt-3 w-64 rounded-lg border border-border-subtle bg-bg-primary p-2 shadow-modal"
                >
                  {categories.length > 0 ? (
                    <>
                      {categories.map((category) => (
                        <Link
                          key={category.id}
                          href={`/category/${category.slug}`}
                          role="menuitem"
                          onClick={() => setCategoriesOpen(false)}
                          className="flex items-center justify-between rounded-md px-3 py-2 text-sm text-ink-primary transition-colors hover:bg-bg-secondary"
                        >
                          <span className="truncate font-medium">{category.name}</span>
                          <span className="spread-tabular text-xs text-ink-secondary">
                            {category.product_count}
                          </span>
                        </Link>
                      ))}
                      <div className="mt-1 border-t border-border-subtle pt-1">
                        <Link
                          href="/shop"
                          role="menuitem"
                          onClick={() => setCategoriesOpen(false)}
                          className="block rounded-md px-3 py-2 text-xs font-semibold text-accent hover:bg-accent-soft"
                        >
                          Browse all products
                        </Link>
                      </div>
                    </>
                  ) : (
                    <div className="px-3 py-4 text-center text-xs text-ink-secondary">
                      No active categories yet.
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            <Link href="/about" className={navLinkClass(pathname === "/about")}>
              About
            </Link>
            <Link href="/contact" className={navLinkClass(pathname === "/contact")}>
              Contact
            </Link>
          </nav>

          {/* Right: Search, Account, Wishlist, Cart */}
          <div className="flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search products"
              className="inline-flex h-9 items-center gap-2 rounded-md border border-transparent px-2.5 text-sm text-ink-secondary transition-colors hover:bg-bg-secondary hover:text-ink-primary md:border-border-subtle md:bg-bg-secondary/60 md:px-3"
            >
              <Search className="h-4 w-4 text-ink-primary" aria-hidden="true" />
              <span className="hidden text-xs md:inline">Search</span>
            </button>

            <Link
              href={isAuthenticated ? "/account" : "/login"}
              aria-label={isAuthenticated ? "My Account" : "Sign in"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-primary transition-colors hover:bg-bg-secondary"
            >
              <User className="h-[18px] w-[18px]" aria-hidden="true" />
            </Link>

            <Link
              href={isAuthenticated ? "/account/wishlist" : "/login?next=/account/wishlist"}
              aria-label="Wishlist"
              className="relative hidden h-9 w-9 items-center justify-center rounded-md text-ink-primary transition-colors hover:bg-bg-secondary sm:inline-flex"
            >
              <Heart className="h-[18px] w-[18px]" aria-hidden="true" />
              {wishlistIds.length > 0 ? (
                <span className="spread-tabular absolute right-1 top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-ink-primary px-1 text-[10px] font-semibold leading-none text-white">
                  {wishlistIds.length > 99 ? "99+" : wishlistIds.length}
                </span>
              ) : null}
            </Link>

            <Link
              href="/cart"
              aria-label={`Shopping cart (${cartCount} items)`}
              className="relative inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-ink-primary transition-colors hover:bg-bg-secondary"
            >
              <ShoppingBag className="h-[18px] w-[18px]" aria-hidden="true" />
              <span
                className={cn(
                  "spread-tabular inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold leading-none",
                  cartCount > 0
                    ? "bg-accent text-white"
                    : "bg-bg-secondary text-ink-secondary"
                )}
              >
                {cartCount > 99 ? "99+" : cartCount}
              </span>
            </Link>
          </div>
        </div>
      </header>

      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />

      {/* Mobile slide-over Drawer menu */}
      <Drawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        side="left"
        size="sm"
        title={
          <Link
            href="/"
            onClick={() => setMobileMenuOpen(false)}
            className="inline-flex items-center"
          >
            <BrandLogo size="sm" />
          </Link>
        }
      >
        <div className="flex flex-col gap-6">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setSearchOpen(true);
            }}
            className="flex h-10 w-full items-center gap-2.5 rounded-md border border-border-subtle bg-bg-secondary px-3 text-sm text-ink-secondary"
          >
            <Search className="h-4 w-4 text-ink-primary" aria-hidden="true" />
            Search products...
          </button>

          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            <Link
              href="/"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-md px-3 py-2.5 text-sm font-medium text-ink-primary hover:bg-bg-secondary"
            >
              Home
            </Link>
            <Link
              href="/shop"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-md px-3 py-2.5 text-sm font-medium text-ink-primary hover:bg-bg-secondary"
            >
              Shop All
            </Link>
            <Link
              href="/cart"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium text-ink-primary hover:bg-bg-secondary"
            >
              <span>Cart</span>
              <span className="spread-tabular text-xs text-ink-secondary">{cartCount}</span>
            </Link>
            <Link
              href={isAuthenticated ? "/account/wishlist" : "/login?next=/account/wishlist"}
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium text-ink-primary hover:bg-bg-secondary"
            >
              <span>Wishlist</span>
              <span className="spread-tabular text-xs text-ink-secondary">
                {wishlistIds.length}
              </span>
            </Link>
            <Link
              href={isAuthenticated ? "/account" : "/login"}
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-md px-3 py-2.5 text-sm font-medium text-ink-primary hover:bg-bg-secondary"
            >
              {isAuthenticated ? "My Account" : "Sign In / Register"}
            </Link>
          </nav>

          {categories.length > 0 ? (
            <div className="border-t border-border-subtle pt-4">
              <p className="px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
                Categories
              </p>
              <div className="mt-2 flex flex-col gap-0.5">
                {categories.map((cat) => (
                  <Link
                    key={cat.id}
                    href={`/category/${cat.slug}`}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between rounded-md px-3 py-2 text-sm text-ink-primary hover:bg-bg-secondary"
                  >
                    <span>{cat.name}</span>
                    <span className="spread-tabular text-xs text-ink-secondary">
                      {cat.product_count}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}

          <div className="border-t border-border-subtle pt-4">
            <p className="px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
              Information
            </p>
            <div className="mt-2 flex flex-col gap-0.5">
              <Link
                href="/about"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md px-3 py-2 text-sm text-ink-secondary hover:bg-bg-secondary hover:text-ink-primary"
              >
                About SPREAD
              </Link>
              <Link
                href="/faq"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md px-3 py-2 text-sm text-ink-secondary hover:bg-bg-secondary hover:text-ink-primary"
              >
                FAQ
              </Link>
              <Link
                href="/contact"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md px-3 py-2 text-sm text-ink-secondary hover:bg-bg-secondary hover:text-ink-primary"
              >
                Contact Us
              </Link>
            </div>
          </div>
        </div>
      </Drawer>
    </>
  );
}
