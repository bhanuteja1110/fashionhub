import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Heart, MapPin, Package } from "lucide-react";
import { formatCurrency } from "@spread/shared";
import { buttonVariants, EmptyState } from "@spread/ui";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/status-badges";
import {
  getStoreSettings,
  getUserAddresses,
  getUserOrders,
  getUserProfile,
  getUserWishlistIds,
} from "@/lib/storefront-data";
import { getCurrentUser } from "@/lib/supabase-helpers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My Account",
};

export default async function AccountDashboardPage() {
  const user = await getCurrentUser();
  if (!user) return null;

  const [profile, orders, addresses, wishlistIds, settings] = await Promise.all([
    getUserProfile(user.id),
    getUserOrders(user.id),
    getUserAddresses(user.id),
    getUserWishlistIds(user.id),
    getStoreSettings(),
  ]);

  const currency = settings.currency || "INR";

  return (
    <div className="space-y-8">
      <div className="border-b border-border-subtle pb-5">
        <h1 className="font-display spread-balance text-2xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-[26px]">
          Welcome back{profile?.full_name ? `, ${profile.full_name}` : ""}
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Manage your orders, delivery addresses, wishlist, and profile details.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Link
          href="/account/orders"
          className="rounded-lg border border-border-subtle bg-bg-primary p-5 transition-all hover:border-[#D5D9E2] hover:shadow-card"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-[0.06em] text-ink-secondary">
              Total Orders
            </span>
            <Package className="h-4 w-4 text-accent" aria-hidden="true" />
          </div>
          <p className="spread-tabular mt-3 text-2xl font-semibold text-ink-primary">
            {orders.length}
          </p>
        </Link>

        <Link
          href="/account/addresses"
          className="rounded-lg border border-border-subtle bg-bg-primary p-5 transition-all hover:border-[#D5D9E2] hover:shadow-card"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-[0.06em] text-ink-secondary">
              Saved Addresses
            </span>
            <MapPin className="h-4 w-4 text-accent" aria-hidden="true" />
          </div>
          <p className="spread-tabular mt-3 text-2xl font-semibold text-ink-primary">
            {addresses.length}
          </p>
        </Link>

        <Link
          href="/account/wishlist"
          className="rounded-lg border border-border-subtle bg-bg-primary p-5 transition-all hover:border-[#D5D9E2] hover:shadow-card"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-[0.06em] text-ink-secondary">
              Wishlist Items
            </span>
            <Heart className="h-4 w-4 text-accent" aria-hidden="true" />
          </div>
          <p className="spread-tabular mt-3 text-2xl font-semibold text-ink-primary">
            {wishlistIds.length}
          </p>
        </Link>
      </div>

      {/* Recent Orders */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-ink-primary">Recent Orders</h2>
          {orders.length > 0 ? (
            <Link
              href="/account/orders"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover"
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
        </div>

        {orders.length > 0 ? (
          <div className="divide-y divide-[#E7E9EE] rounded-lg border border-border-subtle bg-bg-primary">
            {orders.slice(0, 5).map((order) => (
              <Link
                key={order.id}
                href={`/account/orders/${order.id}`}
                className="flex flex-col gap-3 p-4 transition-colors hover:bg-bg-secondary sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-semibold text-ink-primary">
                    {order.order_number}
                  </p>
                  <p className="text-xs text-ink-secondary">
                    {new Date(order.created_at).toLocaleDateString("en-IN", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <OrderStatusBadge status={order.order_status} />
                  <PaymentStatusBadge status={order.payment_status} />
                  <span className="spread-tabular text-sm font-semibold text-ink-primary">
                    {formatCurrency(order.total_amount, currency)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            compact
            icon={<Package className="h-5 w-5" />}
            title="No orders yet"
            description="Once you place an order, you can track its fulfillment timeline here."
            action={
              <Link href="/shop" className={buttonVariants({ variant: "primary", size: "sm" })}>
                Start Shopping
              </Link>
            }
          />
        )}
      </section>
    </div>
  );
}
