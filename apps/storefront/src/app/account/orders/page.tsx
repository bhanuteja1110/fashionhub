import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Package } from "lucide-react";
import { formatCurrency, PAYMENT_METHOD_LABELS } from "@spread/shared";
import {
  buttonVariants,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@spread/ui";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/status-badges";
import { getStoreSettings, getUserOrders } from "@/lib/storefront-data";
import { getCurrentUser } from "@/lib/supabase-helpers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My Orders",
};

export default async function AccountOrdersPage() {
  const user = await getCurrentUser();
  if (!user) return null;

  const [orders, settings] = await Promise.all([
    getUserOrders(user.id),
    getStoreSettings(),
  ]);

  const currency = settings.currency || "INR";

  return (
    <div className="space-y-6">
      <div className="border-b border-border-subtle pb-5">
        <h1 className="font-display spread-balance text-2xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-[26px]">
          Order History
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Order history &amp; live status — track fulfillment progress and shipment details.
        </p>
      </div>

      {orders.length === 0 ? (
        <EmptyState
          icon={<Package className="h-6 w-6" />}
          title="You have no orders yet"
          description="When you place an order, it will appear here with full order details and live fulfillment tracking."
          action={
            <Link href="/shop" className={buttonVariants({ variant: "primary" })}>
              Explore Catalogue
            </Link>
          }
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Payment</TableHead>
                  <TableHead align="right">Total</TableHead>
                  <TableHead align="right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-semibold text-ink-primary">
                      {order.order_number}
                    </TableCell>
                    <TableCell className="text-ink-secondary">
                      {new Date(order.created_at).toLocaleDateString("en-IN", {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </TableCell>
                    <TableCell>
                      <OrderStatusBadge status={order.order_status} />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <PaymentStatusBadge status={order.payment_status} />
                        <span className="text-[11px] text-ink-secondary">
                          {PAYMENT_METHOD_LABELS[order.payment_method] ?? order.payment_method}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell numeric className="font-semibold text-ink-primary">
                      {formatCurrency(order.total_amount, currency)}
                    </TableCell>
                    <TableCell align="right">
                      <Link
                        href={`/account/orders/${order.id}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover"
                      >
                        Details
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {orders.map((order) => (
              <Link
                key={order.id}
                href={`/account/orders/${order.id}`}
                className="block rounded-lg border border-border-subtle bg-bg-primary p-4 shadow-subtle"
              >
                <div className="flex items-start justify-between gap-2">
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
                  <span className="spread-tabular text-sm font-semibold text-ink-primary">
                    {formatCurrency(order.total_amount, currency)}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <OrderStatusBadge status={order.order_status} />
                  <PaymentStatusBadge status={order.payment_status} />
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
