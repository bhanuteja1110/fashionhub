"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  Heart,
  Menu,
  Search,
  ShoppingBag,
  Sparkles,
  User,
  X,
} from "lucide-react";
import type { StoreSettings } from "@spread/shared/types";
import { BrandLogo, cn, Drawer } from "@spread/ui";
import type { CategoryWithCount } from "@/lib/types";
import { useCartWishlist } from "./cart-wishlist-provider";

const SearchModal = dynamic(
  () => import("./search-modal").then((mod) => mod.SearchModal),
  { ssr: false }
);

export interface SiteHeaderProps {
  settings: StoreSettings;
  categories: CategoryWithCount[];
}

const ANNOUNCEMENT_DISMISSED_KEY = "ffh_announcement_dismissed_v1";

export function SiteHeader({ settings, categories }: SiteHeaderProps) {
  const pathname = usePathname();
  const { cartCount, wishlistIds, isAuthenticated } = useCartWishlist();
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchMounted, setSearchMounted] = React.useState(false);
  const openSearch = React.useCallback(() => {
    setSearchMounted(true);
    setSearchOpen(true);
  }, []);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [categoriesOpen, setCategoriesOpen] = React.useState(false);
  const [announcementDismissed, setAnnouncementDismissed] = React.useState(false);
  const dropdownRef = React.useRef<HTMLDivElement | null>(null);

  const announcementText = settings.announcement_text?.trim() || "";

  React.useEffect(() => {
    if (!announcementText) return;
    try {
      const stored = window.sessionStorage.getItem(ANNOUNCEMENT_DISMISSED_KEY);
      if (stored === announcementText) {
        setAnnouncementDismissed(true);
      } else {
        setAnnouncementDismissed(false);
      }
    } catch {
      // Ignore private browsing storage failures
    }
  }, [announcementText]);

  const handleDismissAnnouncement = () => {
    setAnnouncementDismissed(true);
    try {
      window.sessionStorage.setItem(ANNOUNCEMENT_DISMISSED_KEY, announcementText);
    } catch {
      // Ignore
    }
  };

  React.useEffect(() => {
    setCategoriesOpen(false);
    setMobileMenuOpen(false);
  }, [pathname]);

  // Global keyboard shortcuts: Cmd/Ctrl + K and "/" (outside text inputs) open SearchModal
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCategoriesOpen(false);
        setMobileMenuOpen(false);
        setSearchMounted(true);
        setSearchOpen((prev) => !prev);
        return;
      }

      if (
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !searchOpen
      ) {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        const isEditable =
          tag === "input" ||
          tag === "textarea" ||
          tag === "select" ||
          Boolean(target?.isContentEditable);
        if (!isEditable) {
          event.preventDefault();
          setCategoriesOpen(false);
          setMobileMenuOpen(false);
          openSearch();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [openSearch, searchOpen]);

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
      "relative py-1 text-[12px] font-semibold uppercase tracking-[0.09em] transition-colors",
      active
        ? "text-accent after:absolute after:inset-x-0 after:-bottom-[22px] after:h-[2.5px] after:rounded-full after:bg-accent"
        : "text-ink-secondary hover:text-accent"
    );

  const categoriesActive = pathname.startsWith("/category");

  return (
    <>
      {announcementText && !announcementDismissed ? (
        <div
          role="region"
          aria-label="Store announcement"
          className="bg-[#0F265C] text-white"
        >
          <div className="spread-container relative flex min-h-[36px] items-center justify-center py-1.5 pr-9 sm:px-10">
            <p className="inline-flex items-center gap-2 text-center font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-white/95">
              <Sparkles className="h-3 w-3 shrink-0 text-[#93C5FD]" aria-hidden="true" />
              <span>{announcementText}</span>
            </p>
            <button
              type="button"
              onClick={handleDismissAnnouncement}
              aria-label="Dismiss announcement"
              className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-sm text-white/75 transition-colors hover:bg-white/10 hover:text-white sm:right-4"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      <header className="ffh-glass-header sticky top-0 z-40 border-b border-border-subtle/80 bg-white/95">
        <div className="spread-container flex h-16 items-center justify-between gap-2 sm:gap-3">
          {/* Left: Mobile menu toggle + Brand Logo */}
          <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-2.5 lg:flex-initial">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="-ml-1.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-ink-primary transition-colors hover:bg-accent-soft hover:text-accent sm:-ml-2 sm:h-11 sm:min-w-[44px] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <Link
              href="/"
              className="inline-flex min-w-0 max-w-full items-center overflow-hidden transition-opacity hover:opacity-90"
              aria-label={settings.store_name || "Famous Fashion Hub"}
            >
              <BrandLogo size="md" className="min-w-0 max-w-full" />
            </Link>
          </div>

          {/* Center: Desktop horizontal editorial navigation */}
          <nav aria-label="Main navigation" className="hidden items-center gap-7 lg:flex">
            <Link
              href="/"
              aria-current={pathname === "/" ? "page" : undefined}
              className={navLinkClass(pathname === "/")}
            >
              Home
            </Link>
            <Link
              href="/shop"
              aria-current={pathname === "/shop" ? "page" : undefined}
              className={navLinkClass(pathname === "/shop")}
            >
              Shop
            </Link>

            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setCategoriesOpen((prev) => !prev)}
                aria-expanded={categoriesOpen}
                aria-haspopup="menu"
                className={cn(
                  "relative inline-flex items-center gap-1 py-1 text-[12px] font-semibold uppercase tracking-[0.09em] transition-colors",
                  categoriesActive || categoriesOpen
                    ? "text-accent"
                    : "text-ink-secondary hover:text-accent",
                  categoriesActive &&
                    "after:absolute after:inset-x-0 after:-bottom-[22px] after:h-[2.5px] after:rounded-full after:bg-accent"
                )}
              >
                Collections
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
                  className="spread-animate-dropdown absolute left-0 top-full mt-3.5 w-64 rounded-2xl border border-[#C7DAFA] bg-white/98 p-2 shadow-modal ring-1 ring-inset ring-white backdrop-blur-xl"
                >
                  {categories.length > 0 ? (
                    <>
                      {categories.map((category) => {
                        const isCurrentCat = pathname === `/category/${category.slug}`;
                        return (
                          <Link
                            key={category.id}
                            href={`/category/${category.slug}`}
                            role="menuitem"
                            onClick={() => setCategoriesOpen(false)}
                            className={cn(
                              "flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors",
                              isCurrentCat
                                ? "bg-accent-soft font-semibold text-accent"
                                : "text-ink-primary hover:bg-bg-secondary hover:text-accent"
                            )}
                          >
                            <span className="truncate font-medium">{category.name}</span>
                            <span className="spread-tabular font-mono text-[11px] text-ink-muted">
                              {category.product_count}
                            </span>
                          </Link>
                        );
                      })}
                      <div className="mt-1.5 border-t border-border-subtle pt-1.5">
                        <Link
                          href="/shop"
                          role="menuitem"
                          onClick={() => setCategoriesOpen(false)}
                          className="block rounded-lg px-3 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-accent transition-colors hover:bg-accent-soft"
                        >
                          Browse all products →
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

            <Link
              href="/about"
              aria-current={pathname === "/about" ? "page" : undefined}
              className={navLinkClass(pathname === "/about")}
            >
              About
            </Link>
            <Link
              href="/contact"
              aria-current={pathname === "/contact" ? "page" : undefined}
              className={navLinkClass(pathname === "/contact")}
            >
              Contact
            </Link>
          </nav>

          {/* Right: Search, Account, Wishlist, Cart */}
          <div className="flex shrink-0 items-center gap-0 sm:gap-1.5">
            <button
              type="button"
              onClick={openSearch}
              aria-label="Search products"
              aria-keyshortcuts="Meta+K Control+K /"
              className="inline-flex h-9 w-9 items-center justify-center gap-2 rounded-lg border border-transparent px-1 text-sm text-ink-secondary transition-all duration-150 hover:-translate-y-[1px] hover:border-accent/40 hover:bg-white hover:text-accent hover:shadow-card sm:h-11 sm:w-auto sm:min-w-[44px] sm:px-2 md:border-border-subtle md:bg-bg-secondary/90 md:px-3 md:shadow-subtle lg:h-9 lg:min-w-0"
            >
              <Search className="h-[18px] w-[18px] text-accent md:h-4 md:w-4" aria-hidden="true" />
              <span className="hidden text-xs font-medium text-ink-secondary md:inline">
                Search
              </span>
              <kbd className="hidden items-center rounded border border-border-subtle bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink-muted lg:inline-flex">
                ⌘K
              </kbd>
            </button>

            <Link
              href={isAuthenticated ? "/account" : "/login"}
              aria-label={isAuthenticated ? "My Account" : "Sign in"}
              className={cn(
                "inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-primary transition-colors hover:bg-accent-soft hover:text-accent sm:h-11 sm:min-w-[44px] lg:h-9 lg:w-9 lg:min-w-0",
                pathname.startsWith("/account") && "bg-accent-soft text-accent"
              )}
            >
              <User className="h-[18px] w-[18px] sm:h-[19px] sm:w-[19px] lg:h-[18px] lg:w-[18px]" aria-hidden="true" />
            </Link>

            <Link
              href={isAuthenticated ? "/account/wishlist" : "/login?next=/account/wishlist"}
              aria-label={`Wishlist (${wishlistIds.length} saved)`}
              className={cn(
                "relative hidden h-11 min-w-[44px] items-center justify-center rounded-lg text-ink-primary transition-colors hover:bg-accent-soft hover:text-accent sm:inline-flex lg:h-9 lg:w-9 lg:min-w-0",
                pathname === "/account/wishlist" && "bg-accent-soft text-accent"
              )}
            >
              <Heart className="h-[19px] w-[19px] lg:h-[18px] lg:w-[18px]" aria-hidden="true" />
              {wishlistIds.length > 0 ? (
                <span
                  aria-hidden="true"
                  className="spread-tabular absolute right-1.5 top-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold leading-none text-white lg:right-0.5 lg:top-0.5"
                >
                  {wishlistIds.length > 99 ? "99+" : wishlistIds.length}
                </span>
              ) : null}
            </Link>

            <Link
              href="/cart"
              aria-label={`Shopping cart (${cartCount} items)`}
              className={cn(
                "relative inline-flex h-10 items-center justify-center gap-1 rounded-lg px-1.5 text-ink-primary transition-colors hover:bg-accent-soft hover:text-accent sm:h-11 sm:min-w-[44px] sm:gap-1.5 sm:px-2 lg:h-9 lg:min-w-0 lg:px-2.5",
                pathname === "/cart" && "bg-accent-soft text-accent"
              )}
            >
              <ShoppingBag className="h-[18px] w-[18px] sm:h-[19px] sm:w-[19px] lg:h-[18px] lg:w-[18px]" aria-hidden="true" />
              <span
                aria-hidden="true"
                className={cn(
                  "spread-tabular inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold leading-none transition-colors",
                  cartCount > 0
                    ? "bg-accent text-white shadow-subtle"
                    : "bg-bg-secondary text-ink-secondary"
                )}
              >
                {cartCount > 99 ? "99+" : cartCount}
              </span>
            </Link>
          </div>
        </div>
      </header>

      {searchMounted ? (
        <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      ) : null}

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
              openSearch();
            }}
            className="flex h-11 w-full items-center gap-2.5 rounded-lg border border-border-subtle bg-bg-secondary px-3.5 text-sm text-ink-secondary transition-colors hover:border-accent/50"
          >
            <Search className="h-4 w-4 text-accent" aria-hidden="true" />
            Search products...
          </button>

          <nav aria-label="Mobile navigation" className="flex flex-col gap-0.5">
            <Link
              href="/"
              onClick={() => setMobileMenuOpen(false)}
              className={cn(
                "flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium transition-colors",
                pathname === "/"
                  ? "bg-accent-soft font-semibold text-accent"
                  : "text-ink-primary hover:bg-bg-secondary"
              )}
            >
              Home
            </Link>
            <Link
              href="/shop"
              onClick={() => setMobileMenuOpen(false)}
              className={cn(
                "flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium transition-colors",
                pathname === "/shop"
                  ? "bg-accent-soft font-semibold text-accent"
                  : "text-ink-primary hover:bg-bg-secondary"
              )}
            >
              Shop All
            </Link>
            <Link
              href="/cart"
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-h-[44px] items-center justify-between rounded-lg px-3 text-sm font-medium text-ink-primary hover:bg-bg-secondary"
            >
              <span>Cart</span>
              <span className="spread-tabular rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent">
                {cartCount}
              </span>
            </Link>
            <Link
              href={isAuthenticated ? "/account/wishlist" : "/login?next=/account/wishlist"}
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-h-[44px] items-center justify-between rounded-lg px-3 text-sm font-medium text-ink-primary hover:bg-bg-secondary"
            >
              <span>Wishlist</span>
              <span className="spread-tabular text-xs font-semibold text-ink-secondary">
                {wishlistIds.length}
              </span>
            </Link>
            <Link
              href={isAuthenticated ? "/account" : "/login"}
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-ink-primary hover:bg-bg-secondary"
            >
              {isAuthenticated ? "My Account" : "Sign In / Register"}
            </Link>
          </nav>

          {categories.length > 0 ? (
            <div className="border-t border-border-subtle pt-4">
              <p className="px-3 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-accent">
                Collections
              </p>
              <div className="mt-2 flex flex-col gap-0.5">
                {categories.map((cat) => (
                  <Link
                    key={cat.id}
                    href={`/category/${cat.slug}`}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex min-h-[42px] items-center justify-between rounded-lg px-3 text-sm transition-colors",
                      pathname === `/category/${cat.slug}`
                        ? "bg-accent-soft font-semibold text-accent"
                        : "text-ink-primary hover:bg-bg-secondary"
                    )}
                  >
                    <span>{cat.name}</span>
                    <span className="spread-tabular font-mono text-xs text-ink-muted">
                      {cat.product_count}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}

          <div className="border-t border-border-subtle pt-4">
            <p className="px-3 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-ink-muted">
              Information
            </p>
            <div className="mt-2 flex flex-col gap-0.5">
              <Link
                href="/about"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[40px] items-center rounded-lg px-3 text-sm text-ink-secondary hover:bg-bg-secondary hover:text-accent"
              >
                About {settings.store_name || "Famous Fashion Hub"}
              </Link>
              <Link
                href="/faq"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[40px] items-center rounded-lg px-3 text-sm text-ink-secondary hover:bg-bg-secondary hover:text-accent"
              >
                FAQ
              </Link>
              <Link
                href="/contact"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[40px] items-center rounded-lg px-3 text-sm text-ink-secondary hover:bg-bg-secondary hover:text-accent"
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
