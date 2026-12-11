import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, Phone, ShieldCheck, ShoppingBag } from "lucide-react";
import { formatCurrency, formatPhoneForDisplay } from "@spread/shared";
import { createOwnerServerClient } from "@/lib/supabase-server";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@spread/ui";
import { requireOwnerOrStaff } from "@/lib/owner-auth";
import { getCustomerDetail } from "@/lib/owner-data";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/common/status-badge";
import { formatDate, formatDateTime, formatNumber, getPaymentMethodShortLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireOwnerOrStaff(`/customers/${id}`);
  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);
  const detail = await getCustomerDetail(supabase, id);

  if (!detail) {
    notFound();
  }

  const { customer, orders, currency, totalOrders, totalSpending, averageOrderValue } = detail;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link
          href="/customers"
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border-subtle bg-bg-primary text-ink-secondary shadow-subtle hover:bg-bg-secondary hover:text-ink-primary"
          aria-label="Back to customers"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink-primary">
              {customer.full_name || formatPhoneForDisplay(customer.phone) || "Unnamed Customer"}
            </h2>
            <Badge variant="secondary" size="sm">
              Customer
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Registered on {formatDate(customer.created_at)} · Read-only profile view
          </p>
        </div>
      </div>

      {/* Overview Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card padding="sm" className="md:col-span-2">
          <p className="text-xs font-semibold uppercase tracking-[0.05em] text-ink-secondary">
            Contact Details
          </p>
          <div className="mt-3 space-y-2 text-sm">
            <div className="flex items-center gap-2 text-ink-primary">
              <Phone className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
              <span>{formatPhoneForDisplay(customer.phone) || "No phone number on file"}</span>
            </div>
            <div className="flex items-center gap-2 text-ink-primary">
              <Mail className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
              <span>{customer.email || "No email address on file"}</span>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11.5px] text-ink-secondary">
            <ShieldCheck className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>Customer authentication credentials are private and cannot be edited here.</span>
          </div>
        </Card>

        <Card padding="sm">
          <p className="text-xs font-medium text-ink-secondary">Total Orders</p>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-ink-primary">
            {formatNumber(totalOrders)}
          </p>
          <p className="mt-1 text-xs text-ink-secondary">All time</p>
        </Card>

        <Card padding="sm">
          <p className="text-xs font-medium text-ink-secondary">Lifetime Spend</p>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-ink-primary">
            {formatCurrency(totalSpending, currency)}
          </p>
          <p className="mt-1 text-xs tabular-nums text-ink-secondary">
            Avg. {formatCurrency(averageOrderValue, currency)} / eligible order
          </p>
        </Card>
      </div>

      {/* Complete Order History */}
      <Card>
        <CardHeader className="border-b border-border-subtle pb-4">
          <CardTitle>Order History ({orders.length})</CardTitle>
          <CardDescription>All orders placed by this customer.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {orders.length === 0 ? (
            <EmptyState
              compact
              icon={<ShoppingBag className="h-5 w-5" />}
              title="No orders yet"
              description="This customer has registered an account but has not placed any orders yet."
              className="rounded-none border-0"
            />
          ) : (
            <Table wrapperClassName="rounded-none border-0 shadow-none">
              <TableHeader>
                <TableRow>
                  <TableHead>Order #</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Payment Method</TableHead>
                  <TableHead>Payment Status</TableHead>
                  <TableHead>Order Status</TableHead>
                  <TableHead align="right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell>
                      <Link
                        href={`/orders/${order.id}`}
                        className="font-mono text-xs font-semibold text-accent hover:underline"
                      >
                        {order.order_number}
                      </Link>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-ink-secondary">
                      {formatDateTime(order.created_at)}
                    </TableCell>
                    <TableCell className="text-xs text-ink-secondary">
                      {getPaymentMethodShortLabel(order.payment_method)}
                    </TableCell>
                    <TableCell>
                      <PaymentStatusBadge status={order.payment_status} size="sm" />
                    </TableCell>
                    <TableCell>
                      <OrderStatusBadge status={order.order_status} size="sm" />
                    </TableCell>
                    <TableCell numeric className="font-semibold">
                      {formatCurrency(order.total_amount, currency)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
