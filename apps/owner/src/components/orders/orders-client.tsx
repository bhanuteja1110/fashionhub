"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Eye, Search, ShoppingBag } from "lucide-react";
import {
  formatCurrency,
  isPartialCodOrder,
  ORDER_STATUS_LABELS,
  type OrderStatus,
  type PaymentStatus,
} from "@spread/shared";
import {
  Card,
  EmptyState,
  Input,
  Pagination,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@spread/ui";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/common/status-badge";
import { formatDateTime, getPaymentMethodShortLabel } from "@/lib/format";
import type { OwnerOrderListItem } from "@/lib/owner-data";

const STATUS_TABS: ("all" | OrderStatus)[] = [
  "all",
  "pending",
  "confirmed",
  "processing",
  "packed",
  "shipped",
  "delivered",
  "cancelled",
];

const PAGE_SIZE = 20;

export function OrdersClient({
  orders,
  currency,
}: {
  orders: OwnerOrderListItem[];
  currency: string;
}) {
  const searchParams = useSearchParams();
  const initialStatusParam = searchParams.get("status") as "all" | OrderStatus | null;
  const validInitialStatus =
    initialStatusParam && STATUS_TABS.includes(initialStatusParam) ? initialStatusParam : "all";

  const [statusTab, setStatusTab] = React.useState<"all" | OrderStatus>(validInitialStatus);
  const [search, setSearch] = React.useState("");
  const [paymentFilter, setPaymentFilter] = React.useState<"all" | PaymentStatus>("all");
  const [page, setPage] = React.useState(1);

  const counts = React.useMemo(() => {
    const map: Record<string, number> = { all: orders.length };
    for (const st of STATUS_TABS) {
      if (st !== "all") map[st] = 0;
    }
    for (const order of orders) {
      map[order.order_status] = (map[order.order_status] ?? 0) + 1;
    }
    return map;
  }, [orders]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusTab !== "all" && order.order_status !== statusTab) return false;
      if (paymentFilter !== "all" && order.payment_status !== paymentFilter) return false;
      if (q) {
        const hit =
          order.order_number.toLowerCase().includes(q) ||
          order.customer_name_snapshot.toLowerCase().includes(q) ||
          order.customer_phone_snapshot.toLowerCase().includes(q) ||
          order.customer_email_snapshot.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [orders, statusTab, paymentFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  React.useEffect(() => {
    setPage(1);
  }, [statusTab, paymentFilter, search]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink-primary">Orders</h2>
        <p className="mt-0.5 text-sm text-ink-secondary">
          Track customer purchases, update fulfillment stages, and enter manual courier tracking.
        </p>
      </div>

      {/* Status Filter Tabs */}
      <Tabs
        value={statusTab}
        onValueChange={(val) => setStatusTab(val as "all" | OrderStatus)}
      >
        <TabsList>
          {STATUS_TABS.map((tab) => (
            <TabsTrigger key={tab} value={tab} badge={counts[tab] ?? 0}>
              {tab === "all" ? "All" : ORDER_STATUS_LABELS[tab]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {/* Search & Payment Filter */}
      <Card padding="sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            placeholder="Search order #, customer name, phone, or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
          <Select
            aria-label="Filter by payment status"
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value as "all" | PaymentStatus)}
            options={[
              { value: "all", label: "All Payment Statuses" },
              { value: "paid", label: "Paid" },
              { value: "partially_paid", label: "Partially Paid (COD Advance)" },
              { value: "unpaid", label: "Unpaid (COD)" },
              { value: "pending", label: "Pending" },
              { value: "failed", label: "Failed" },
              { value: "refunded", label: "Refunded" },
            ]}
          />
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag className="h-5 w-5" />}
          title={orders.length === 0 ? "No orders yet" : "No matching orders"}
          description={
            orders.length === 0
              ? "When customers complete checkout on the Famous Fashion Hub storefront, orders will appear here."
              : "Try switching status tabs or clearing your search filter."
          }
        />
      ) : (
        <div className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order #</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Date</TableHead>
                <TableHead align="right">Amount</TableHead>
                <TableHead>Payment Method</TableHead>
                <TableHead>Payment Status</TableHead>
                <TableHead>Order Status</TableHead>
                <TableHead align="right">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageItems.map((order) => (
                <TableRow key={order.id}>
                  <TableCell>
                    <Link
                      href={`/orders/${order.id}`}
                      className="font-mono text-xs font-semibold text-accent hover:underline"
                    >
                      {order.order_number}
                    </Link>
                    <p className="text-[11px] text-ink-secondary">
                      {order.item_count} {order.item_count === 1 ? "item" : "items"}
                    </p>
                  </TableCell>
                  <TableCell>
                    <p className="font-medium text-ink-primary">{order.customer_name_snapshot}</p>
                    <p className="text-xs text-ink-secondary">
                      {order.customer_phone_snapshot || order.customer_email_snapshot || "—"}
                    </p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-ink-secondary">
                    {formatDateTime(order.created_at)}
                  </TableCell>
                  <TableCell numeric className="font-semibold">
                    <div>{formatCurrency(order.total_amount, currency)}</div>
                    {isPartialCodOrder(order) ? (
                      <p className="text-[11px] font-normal text-ink-secondary">
                        Adv {formatCurrency(order.cod_advance_amount, currency)} · Bal{" "}
                        {formatCurrency(order.cod_balance_amount, currency)}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-xs text-ink-secondary">
                    {isPartialCodOrder(order)
                      ? "Partial COD"
                      : getPaymentMethodShortLabel(order.payment_method)}
                  </TableCell>
                  <TableCell>
                    <PaymentStatusBadge status={order.payment_status} size="sm" />
                  </TableCell>
                  <TableCell>
                    <OrderStatusBadge status={order.order_status} size="sm" />
                  </TableCell>
                  <TableCell align="right">
                    <Link
                      href={`/orders/${order.id}`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-border-subtle bg-bg-primary px-2.5 text-xs font-medium text-ink-primary hover:bg-bg-secondary"
                    >
                      <Eye className="h-3.5 w-3.5 text-ink-secondary" />
                      Manage
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <Pagination
            page={safePage}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={PAGE_SIZE}
            itemLabel="orders"
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}
