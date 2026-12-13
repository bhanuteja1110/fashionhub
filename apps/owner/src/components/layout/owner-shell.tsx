"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Boxes,
  ExternalLink,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShoppingBag,
  TicketPercent,
  Users,
} from "lucide-react";
import { createSupabaseBrowserClient, isSupabaseConfigured, type UserRole } from "@spread/shared";
import { Badge, BrandLogo, Button, cn, Drawer } from "@spread/ui";
import { OwnerRealtimeSync } from "./owner-realtime-sync";

const SIDEBAR_STORAGE_KEY = "ffh_owner_sidebar_collapsed";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Products", href: "/products", icon: Package },
  { label: "Categories", href: "/categories", icon: FolderTree },
  { label: "Inventory", href: "/inventory", icon: Boxes },
  { label: "Orders", href: "/orders", icon: ShoppingBag },
  { label: "Customers", href: "/customers", icon: Users },
  { label: "Coupons", href: "/coupons", icon: TicketPercent },
  { label: "Settings", href: "/settings", icon: Settings },
];

function resolveSectionTitle(pathname: string): string {
  if (pathname.startsWith("/products/new")) return "Add Product";
  if (pathname.includes("/products/") && pathname.endsWith("/edit")) return "Edit Product";
  if (pathname.startsWith("/products")) return "Products";
  if (pathname.startsWith("/categories")) return "Categories";
  if (pathname.startsWith("/inventory")) return "Inventory";
  if (pathname.startsWith("/orders/")) return "Order Details";
  if (pathname.startsWith("/orders")) return "Orders";
  if (pathname.startsWith("/customers/")) return "Customer Profile";
  if (pathname.startsWith("/customers")) return "Customers";
  if (pathname.startsWith("/coupons")) return "Coupons & Discounts";
  if (pathname.startsWith("/settings")) return "Store Settings";
  return "Dashboard";
}

export interface OwnerShellProps {
  storeName: string;
  storeUrl: string;
  ownerName: string;
  ownerEmail: string;
  role: UserRole;
  children: React.ReactNode;
}

export function OwnerShell({
  storeName,
  storeUrl,
  ownerName,
  ownerEmail,
  role,
  children,
}: OwnerShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const [loggingOut, setLoggingOut] = React.useState(false);

  const sectionTitle = resolveSectionTitle(pathname);

  // Hydrate persisted sidebar collapsed preference strictly on client to avoid SSR mismatch
  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === "true") {
        setCollapsed(true);
      }
    } catch {
      // Ignore storage access errors in restricted environments
    }
  }, []);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  function handleSetCollapsed(next: boolean) {
    setCollapsed(next);
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage write errors
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const tasks: Promise<unknown>[] = [
        fetch("/api/auth/logout", { method: "POST" }),
      ];
      if (isSupabaseConfigured()) {
        const supabase = createSupabaseBrowserClient();
        tasks.push(supabase.auth.signOut());
      }
      await Promise.allSettled(tasks);
    } finally {
      setLoggingOut(false);
      router.replace("/login");
      router.refresh();
    }
  }

  function renderNavItems(isCollapsed: boolean) {
    return (
      <nav aria-label="Owner Navigation" className="flex flex-1 flex-col gap-1 px-3 py-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));

          return (
            <Link
              key={item.href}
              href={item.href}
              title={isCollapsed ? item.label : undefined}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] font-medium transition-all duration-150",
                isCollapsed && "justify-center px-2",
                isActive
                  ? "bg-gradient-to-r from-accent-soft to-[#E6F0FF] font-semibold text-accent shadow-[inset_0_0_0_1px_rgb(var(--accent-rgb)/0.18),0_4px_12px_-4px_rgb(var(--accent-rgb)/0.22)]"
                  : "text-ink-secondary hover:bg-bg-secondary hover:text-ink-primary"
              )}
            >
              {isActive && !isCollapsed ? (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-r-full bg-accent"
                />
              ) : null}
              <Icon
                className={cn(
                  "h-[17px] w-[17px] shrink-0 transition-colors",
                  isActive ? "text-accent" : "text-ink-muted group-hover:text-ink-primary"
                )}
              />
              {!isCollapsed ? <span className="truncate">{item.label}</span> : null}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <div className="ffh-owner-canvas flex min-h-screen text-ink-primary">
      <OwnerRealtimeSync />
      {/* Desktop / Tablet Fixed Left Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-border-subtle bg-white/95 shadow-[4px_0_28px_-14px_rgba(11,23,54,0.12)] backdrop-blur-md transition-[width] duration-200 md:flex",
          collapsed ? "w-[72px]" : "w-[244px]"
        )}
      >
        <div
          className={cn(
            "flex h-16 shrink-0 items-center border-b border-border-subtle px-4",
            collapsed ? "justify-center" : "justify-between"
          )}
        >
          <Link href="/dashboard" className="inline-flex items-center overflow-hidden">
            <BrandLogo size="sm" subtitle={collapsed ? undefined : "Owner"} compact={collapsed} />
          </Link>
          {!collapsed ? (
            <button
              type="button"
              onClick={() => handleSetCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-ink-secondary transition-colors hover:bg-bg-secondary hover:text-ink-primary"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {renderNavItems(collapsed)}

        <div className="border-t border-border-subtle p-3">
          {collapsed ? (
            <button
              type="button"
              onClick={() => handleSetCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="mx-auto flex h-9 w-9 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-bg-secondary hover:text-ink-primary"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          ) : (
            <div className="space-y-2.5">
              <div className="rounded-xl border border-border-subtle bg-gradient-to-br from-bg-secondary/95 to-accent-soft/40 px-3 py-2.5 shadow-subtle">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-ink-primary">
                    {ownerName || storeName}
                  </span>
                  <Badge variant={role === "owner" ? "accent" : "secondary"} size="sm">
                    {role === "owner" ? "Owner" : "Staff"}
                  </Badge>
                </div>
                <p className="mt-0.5 truncate text-[11.5px] text-ink-secondary">{ownerEmail}</p>
              </div>
              <a
                href={storeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between rounded-md border border-border-subtle bg-bg-primary px-3 py-2 text-xs font-medium text-ink-primary shadow-subtle transition-colors hover:border-border-strong hover:bg-bg-secondary"
              >
                <span>Open Storefront</span>
                <ExternalLink className="h-3.5 w-3.5 text-ink-secondary" />
              </a>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      <Drawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        side="left"
        size="sm"
        header={
          <div className="flex items-center justify-between">
            <BrandLogo size="sm" subtitle="Owner" />
          </div>
        }
        footer={
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink-primary">{ownerName || "Owner"}</p>
                <p className="truncate text-ink-secondary">{ownerEmail}</p>
              </div>
              <Badge variant={role === "owner" ? "accent" : "secondary"} size="sm">
                {role === "owner" ? "Owner" : "Staff"}
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={storeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md border border-border-subtle bg-bg-primary px-3 text-xs font-medium text-ink-primary hover:bg-bg-secondary"
              >
                <span>Storefront</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <Button
                variant="outline"
                size="sm"
                onClick={handleLogout}
                loading={loggingOut}
                aria-label="Log out"
                leftIcon={<LogOut className="h-3.5 w-3.5" />}
                className="h-10"
              >
                Logout
              </Button>
            </div>
          </div>
        }
      >
        <div className="-mx-5 -my-5">{renderNavItems(false)}</div>
      </Drawer>

      {/* Main Content Column */}
      <div
        className={cn(
          "flex min-h-screen min-w-0 flex-1 flex-col transition-[padding] duration-200",
          collapsed ? "md:pl-[72px]" : "md:pl-[244px]"
        )}
      >
        {/* Top Bar */}
        <header className="ffh-owner-glass-header sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border-subtle/80 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-border-subtle bg-bg-primary text-ink-primary shadow-subtle transition-colors hover:bg-bg-secondary md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-[17px] font-semibold tracking-[-0.02em] text-ink-primary sm:text-[18px]">
                {sectionTitle}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <a
              href={storeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden items-center gap-1.5 rounded-md border border-border-subtle bg-bg-primary px-3 py-1.5 text-xs font-medium text-ink-primary shadow-subtle transition-colors hover:border-border-strong hover:bg-bg-secondary sm:inline-flex"
            >
              <span>View Storefront</span>
              <ExternalLink className="h-3.5 w-3.5 text-ink-secondary" />
            </a>

            <div className="hidden items-center gap-2 border-l border-border-subtle pl-3 lg:flex">
              <span className="max-w-[160px] truncate text-xs font-medium text-ink-primary">
                {ownerName || ownerEmail}
              </span>
              <Badge variant={role === "owner" ? "accent" : "secondary"} size="sm">
                {role === "owner" ? "Owner" : "Staff"}
              </Badge>
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              loading={loggingOut}
              aria-label="Log out"
              title="Log out"
              className="h-11 min-w-[44px] sm:h-9 sm:min-w-0"
              leftIcon={<LogOut className="h-3.5 w-3.5" />}
            >
              <span className="hidden sm:inline">Logout</span>
            </Button>
          </div>
        </header>

        {/* Page Body */}
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 focus:outline-none sm:px-6 lg:px-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
