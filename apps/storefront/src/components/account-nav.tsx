"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Heart,
  LayoutDashboard,
  LogOut,
  MapPin,
  Package,
  User,
} from "lucide-react";
import { createSupabaseBrowserClient, isSupabaseConfigured } from "@spread/shared";
import { cn, useToast } from "@spread/ui";

const NAV_ITEMS = [
  { href: "/account", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/account/orders", label: "Orders", icon: Package, exact: false },
  { href: "/account/addresses", label: "Addresses", icon: MapPin, exact: false },
  { href: "/account/wishlist", label: "Wishlist", icon: Heart, exact: false },
  { href: "/account/profile", label: "Profile", icon: User, exact: false },
] as const;

export function AccountNav({
  fullName,
  phone,
  email,
}: {
  fullName: string;
  phone?: string;
  email?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();
  const [signingOut, setSigningOut] = React.useState(false);

  const handleSignOut = async () => {
    if (!isSupabaseConfigured() || signingOut) return;
    setSigningOut(true);
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
      toast({ variant: "info", title: "Signed out" });
      router.push("/");
      router.refresh();
    } catch {
      toast({
        variant: "error",
        title: "Sign out failed",
        description: "Check your internet connection and try again.",
      });
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <aside className="space-y-4">
      <div className="rounded-lg border border-border-subtle bg-bg-primary p-4">
        <p className="truncate text-sm font-semibold text-ink-primary">
          {fullName || "Famous Fashion Hub Customer"}
        </p>
        {email || phone ? (
          <p className="truncate text-xs text-ink-secondary">{email || phone}</p>
        ) : null}
      </div>

      <nav
        aria-label="Account navigation"
        className="flex gap-1.5 overflow-x-auto rounded-lg border border-border-subtle bg-bg-primary p-2 lg:flex-col lg:gap-1"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "inline-flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-accent-soft text-accent"
                  : "text-ink-secondary hover:bg-bg-secondary hover:text-ink-primary"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}

        <button
          type="button"
          disabled={signingOut}
          onClick={handleSignOut}
          className="inline-flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium text-[#DC2626] transition-colors hover:bg-[#FEF2F2] disabled:opacity-50 lg:mt-2 lg:border-t lg:border-border-subtle lg:pt-3"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{signingOut ? "Signing out..." : "Sign Out"}</span>
        </button>
      </nav>
    </aside>
  );
}
