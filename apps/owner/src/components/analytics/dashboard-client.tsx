"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  CreditCard,
  IndianRupee,
  Package,
  ShoppingBag,
  Users,
} from "lucide-react";
import {
  formatCurrency,
  ORDER_STATUS_LABELS,
  type OrderStatus,
} from "@spread/shared";
import {
  Card,
  CardContent,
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
import { RevenueChart } from "@/components/analytics/revenue-chart";
import {
  OrderStatusBadge,
  PaymentStatusBadge,
  StockStatusBadge,
} from "@/components/common/status-badge";
import { formatDate, formatNumber, getPaymentMethodShortLabel } from "@/lib/format";
import type { DashboardData } from "@/lib/owner-data";

const ORDERED_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "processing",
  "packed",
  "shipped",
  "delivered",
  "cancelled",
];

const STATUS_BAR_COLORS: Record<OrderStatus, string> = {
  pending: "bg-[#D97706]",
  confirmed: "bg-[#2563EB]",
  processing: "bg-[#3B82F6]",
  packed: "bg-[#6366F1]",
  shipped: "bg-[#0284C7]",
  delivered: "bg-[#16A34A]",
  cancelled: "bg-[#DC2626]",
};

export function DashboardClient({ data }: { data: DashboardData }) {
  const { currency, kpis } = data;

  const kpiCards = [
    {
      label: "Total Revenue",
      value: formatCurrency(kpis.totalRevenue, currency),
      sub: `Avg. order ${formatCurrency(kpis.averageOrderValue, currency)}`,
      icon: IndianRupee,
      href: "/orders",
    },
    {
      label: "Total Orders",
      value: formatNumber(kpis.totalOrders),
      sub: `${formatNumber(data.orderStatusCounts.delivered)} delivered`,
      icon: ShoppingBag,
      href: "/orders",
    },
    {
      label: "Pending Orders",
      value: formatNumber(kpis.pendingOrders),
      sub: "Awaiting confirmation",
      icon: Clock,
      href: "/orders?status=pending",
    },
    {
      label: "Total Products",
      value: formatNumber(kpis.totalProducts),
      sub: `${formatNumber(kpis.publishedProducts)} published`,
      icon: Package,
      href: "/products",
    },
    {
      label: "Low Stock Products",
      value: formatNumber(kpis.lowStockProducts),
      sub: `${formatNumber(data.lowStockAlerts.length)} variant alerts`,
      icon: AlertTriangle,
      href: "/inventory",
      alert: kpis.lowStockProducts > 0,
    },
    {
      label: "Registered Customers",
      value: formatNumber(kpis.registeredCustomers),
      sub: "Verified storefront accounts",
      icon: Users,
      href: "/customers",
    },
  ];

  const totalOrdersForBar = Math.max(kpis.totalOrders, 1);
  const totalCategoryRevenue = data.categorySales.reduce((s, c) => s + c.revenue, 0);

  return (
    <div className="space-y-6">
      {/* 6 Top KPI Summary Cards */}
      <section aria-label="Key store metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link key={kpi.label} href={kpi.href} className="block">
              <Card interactive className="h-full">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-secondary">{kpi.label}</span>
                    <span
                      className={
                        kpi.alert
                          ? "inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#FFFBEB] text-[#D97706]"
                          : "inline-flex h-7 w-7 items-center justify-center rounded-md bg-bg-secondary text-ink-secondary"
                      }
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="mt-2.5 text-2xl font-semibold tracking-[-0.02em] tabular-nums text-ink-primary">
                    {kpi.value}
                  </p>
                  <p className="mt-1 truncate text-[11.5px] tabular-nums text-ink-secondary">
                    {kpi.sub}
                  </p>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </section>

      {/* Interactive Revenue Chart */}
      <RevenueChart orders={data.revenueOrders} currency={currency} />

      {/* Order Status Distribution & Sales Breakdown */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Order Status Distribution */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border-subtle pb-4">
            <CardTitle>Order Status Distribution</CardTitle>
            <Link
              href="/orders"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover"
            >
              View All
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-3.5 pt-5">
            {kpis.totalOrders === 0 ? (
              <EmptyState
                compact
                icon={<ShoppingBag className="h-5 w-5" />}
                title="No orders yet"
                description="Order lifecycle distribution will appear here once customers place orders."
                className="border-0 py-6"
              />
            ) : (
              ORDERED_STATUSES.map((status) => {
                const count = data.orderStatusCounts[status] ?? 0;
                const pct = Math.round((count / totalOrdersForBar) * 100);
                return (
                  <div key={status} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-ink-primary">
                        {ORDER_STATUS_LABELS[status]}
                      </span>
                      <span className="tabular-nums text-ink-secondary">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-bg-secondary">
                      <div
                        className={`h-full rounded-full ${STATUS_BAR_COLORS[status]}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Sales Breakdown (Category & Payment Method) */}
        <Card>
          <CardHeader className="border-b border-border-subtle pb-4">
            <CardTitle>Sales Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6 pt-5">
            {/* By Payment Method */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-[0.05em] text-ink-secondary">
                By Payment Method
              </h4>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {data.paymentMethodSales.map((pm) => (
                  <div
                    key={pm.method}
                    className="rounded-md border border-border-subtle bg-bg-secondary/60 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink-secondary">{pm.label}</span>
                      <CreditCard className="h-3.5 w-3.5 text-ink-secondary" aria-hidden="true" />
                    </div>
                    <p className="mt-1.5 text-lg font-semibold tabular-nums text-ink-primary">
                      {formatCurrency(pm.revenue, currency)}
                    </p>
                    <p className="mt-0.5 text-[11.5px] tabular-nums text-ink-secondary">
                      {pm.orderCount} active {pm.orderCount === 1 ? "order" : "orders"}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* By Category */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-[0.05em] text-ink-secondary">
                Revenue by Category
              </h4>
              {data.categorySales.length === 0 ? (
                <p className="mt-3 text-sm text-ink-secondary">
                  No eligible category sales recorded yet.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {data.categorySales.slice(0, 5).map((cat) => {
                    const pct =
                      totalCategoryRevenue > 0
                        ? Math.round((cat.revenue / totalCategoryRevenue) * 100)
                        : 0;
                    return (
                      <div key={cat.categoryId} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-ink-primary">{cat.categoryName}</span>
                          <span className="tabular-nums text-ink-secondary">
                            {formatCurrency(cat.revenue, currency)} · {cat.unitsSold} sold
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-secondary">
                          <div
                            className="h-full rounded-full bg-accent"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Orders Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b border-border-subtle pb-4">
          <CardTitle>Recent Orders</CardTitle>
          <Link
            href="/orders"
            className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover"
          >
            Manage Orders
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          {data.recentOrders.length === 0 ? (
            <EmptyState
              compact
              icon={<ShoppingBag className="h-5 w-5" />}
              title="No orders placed yet"
              description="New customer orders from the SPREAD storefront will appear here in real time."
              className="rounded-none border-0"
            />
          ) : (
            <Table wrapperClassName="rounded-none border-0 shadow-none">
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Payment</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead align="right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.recentOrders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-medium">
                      <Link
                        href={`/orders/${order.id}`}
                        className="font-mono text-xs font-semibold text-accent hover:underline"
                      >
                        {order.order_number}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink-primary">
                          {order.customer_name_snapshot}
                        </p>
                        <p className="truncate text-xs text-ink-secondary">
                          {order.customer_email_snapshot}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-ink-secondary">
                      {formatDate(order.created_at)}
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
                    <TableCell numeric className="font-medium">
                      {formatCurrency(order.total_amount, currency)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Bottom 3-Column Grid: Best Sellers, Low Stock Alerts, Recent Customer Activity */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Best-Selling Products */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border-subtle pb-4">
            <CardTitle>Best-Selling Products</CardTitle>
            <Link
              href="/products"
              className="text-xs font-medium text-accent hover:text-accent-hover"
            >
              Catalog
            </Link>
          </CardHeader>
          <CardContent className="pt-4">
            {data.bestSellingProducts.length === 0 ? (
              <EmptyState
                compact
                icon={<Package className="h-5 w-5" />}
                title="No sales yet"
                description="Top-selling products by units ordered will appear once orders arrive."
                className="border-0 py-6"
              />
            ) : (
              <ul className="divide-y divide-border-subtle">
                {data.bestSellingProducts.map((item) => (
                  <li key={`${item.productId ?? item.sku}`} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md border border-border-subtle bg-bg-secondary">
                      {item.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-ink-secondary">
                          <Package className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      {item.productId ? (
                        <Link
                          href={`/products/${item.productId}/edit`}
                          className="block truncate text-sm font-medium text-ink-primary hover:text-accent"
                        >
                          {item.name}
                        </Link>
                      ) : (
                        <p className="truncate text-sm font-medium text-ink-primary">{item.name}</p>
                      )}
                      <p className="truncate font-mono text-[11px] text-ink-secondary">
                        {item.sku}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold tabular-nums text-ink-primary">
                        {item.unitsSold} sold
                      </p>
                      <p className="text-[11.5px] tabular-nums text-ink-secondary">
                        {formatCurrency(item.revenue, currency)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Low-Stock Alerts */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border-subtle pb-4">
            <CardTitle>Low-Stock Alerts</CardTitle>
            <Link
              href="/inventory"
              className="text-xs font-medium text-accent hover:text-accent-hover"
            >
              Adjust Stock
            </Link>
          </CardHeader>
          <CardContent className="pt-4">
            {data.lowStockAlerts.length === 0 ? (
              <EmptyState
                compact
                icon={<AlertTriangle className="h-5 w-5" />}
                title="Inventory looks healthy"
                description="All active product variants are above their low-stock thresholds."
                className="border-0 py-6"
              />
            ) : (
              <ul className="divide-y divide-border-subtle">
                {data.lowStockAlerts.map((alert) => (
                  <li
                    key={alert.variantId}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <Link
                        href="/inventory"
                        className="block truncate text-sm font-medium text-ink-primary hover:text-accent"
                      >
                        {alert.productName}
                      </Link>
                      <p className="truncate text-xs text-ink-secondary">
                        {alert.variantTitle} · <span className="font-mono">{alert.sku}</span>
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-xs font-semibold tabular-nums text-ink-primary">
                        {alert.stockQuantity} left
                      </span>
                      <StockStatusBadge status={alert.status} size="sm" />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Recent Customer Activity */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border-subtle pb-4">
            <CardTitle>Recent Customers</CardTitle>
            <Link
              href="/customers"
              className="text-xs font-medium text-accent hover:text-accent-hover"
            >
              View All
            </Link>
          </CardHeader>
          <CardContent className="pt-4">
            {data.recentCustomers.length === 0 ? (
              <EmptyState
                compact
                icon={<Users className="h-5 w-5" />}
                title="No registered customers"
                description="Customers who create accounts on the storefront will appear here."
                className="border-0 py-6"
              />
            ) : (
              <ul className="divide-y divide-border-subtle">
                {data.recentCustomers.map((customer) => (
                  <li
                    key={customer.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/customers/${customer.id}`}
                        className="block truncate text-sm font-medium text-ink-primary hover:text-accent"
                      >
                        {customer.full_name}
                      </Link>
                      <p className="truncate text-xs text-ink-secondary">{customer.email}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-xs font-semibold tabular-nums text-ink-primary">
                        {formatCurrency(customer.totalSpend, currency)}
                      </p>
                      <p className="text-[11px] tabular-nums text-ink-secondary">
                        {customer.orderCount} {customer.orderCount === 1 ? "order" : "orders"}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
