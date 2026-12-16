"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  MapPin,
  Package,
  ShieldCheck,
  Truck,
  User,
} from "lucide-react";
import {
  formatCurrency,
  getAllowedNextOrderStatuses,
  isPartialCodOrder,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  type OrderStatus,
} from "@spread/shared";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Dialog,
  FormField,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  useToast,
} from "@spread/ui";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/common/status-badge";
import { formatDateTime } from "@/lib/format";
import type { OwnerOrderDetail } from "@/lib/owner-data";

export function OrderDetailClient({
  detail,
  isOwner,
}: {
  detail: OwnerOrderDetail;
  isOwner: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const { order, items, payments, history, currency } = detail;
  const isUnpaidOnline =
    order.total_amount > 0 &&
    (order.payment_method === "razorpay" || isPartialCodOrder(order)) &&
    (order.payment_status === "pending" ||
      order.payment_status === "failed" ||
      order.payment_status === "unpaid");

  const allowedNext = getAllowedNextOrderStatuses(order.order_status).filter((st) => {
    if (!isOwner && st === "cancelled") return false;
    if (
      !isOwner &&
      st === "delivered" &&
      order.payment_method === "cod" &&
      (order.payment_status === "unpaid" ||
        order.payment_status === "pending" ||
        order.payment_status === "partially_paid")
    ) {
      return false;
    }
    if (isUnpaidOnline && st !== "cancelled") return false;
    return true;
  });
  const isTerminal =
    order.order_status === "delivered" || order.order_status === "cancelled";

  const [nextStatus, setNextStatus] = React.useState<OrderStatus | "">(allowedNext[0] ?? "");
  const [note, setNote] = React.useState("");
  const [courierName, setCourierName] = React.useState(order.courier_name ?? "");
  const [trackingNumber, setTrackingNumber] = React.useState(order.tracking_number ?? "");
  const [updatingStatus, setUpdatingStatus] = React.useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = React.useState(false);

  const [codConfirmOpen, setCodConfirmOpen] = React.useState(false);
  const [codReference, setCodReference] = React.useState("");
  const [settlingCod, setSettlingCod] = React.useState(false);

  React.useEffect(() => {
    const freshNext = getAllowedNextOrderStatuses(order.order_status);
    setNextStatus(freshNext[0] ?? "");
    setCourierName(order.courier_name ?? "");
    setTrackingNumber(order.tracking_number ?? "");
  }, [order.order_status, order.courier_name, order.tracking_number]);

  function handleStatusFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!nextStatus) return;

    if (nextStatus === "cancelled") {
      setCancelConfirmOpen(true);
      return;
    }

    void executeStatusUpdate(nextStatus);
  }

  async function executeStatusUpdate(targetStatus: OrderStatus) {
    setUpdatingStatus(true);
    try {
      const res = await fetch(`/api/orders/${order.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          new_status: targetStatus,
          note: note.trim() || null,
          courier_name:
            order.courier_name && courierName.trim() === "" ? "" : courierName.trim() || null,
          tracking_number:
            order.tracking_number && trackingNumber.trim() === ""
              ? ""
              : trackingNumber.trim() || null,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        result?: { stock_restored?: boolean; order_status?: OrderStatus };
      };

      if (!res.ok) {
        throw new Error(data.error || "Failed to update order status.");
      }

      toast({
        variant: "success",
        title: `Order marked as ${ORDER_STATUS_LABELS[targetStatus]}`,
        description: data.result?.stock_restored
          ? "Reserved inventory stock has been safely restored."
          : "Order timeline and fulfillment state updated.",
      });

      setNote("");
      setCancelConfirmOpen(false);
      router.refresh();
    } catch (err) {
      toast({
        variant: "error",
        title: "Status update failed",
        description: err instanceof Error ? err.message : "Could not update order status.",
      });
      setCancelConfirmOpen(false);
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleConfirmCodCollected(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setSettlingCod(true);
    try {
      const trimmedRef = codReference.trim();
      const res = await fetch(`/api/orders/${order.id}/cod-payment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference: trimmedRef.length > 0 ? trimmedRef : null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to record COD collection.");
      }
      toast({
        variant: "success",
        title: "COD payment recorded as Paid",
        description: trimmedRef ? `Saved with reference: ${trimmedRef}` : undefined,
      });
      setCodConfirmOpen(false);
      setCodReference("");
      router.refresh();
    } catch (err) {
      toast({
        variant: "error",
        title: "Payment update failed",
        description: err instanceof Error ? err.message : "Could not mark COD paid.",
      });
    } finally {
      setSettlingCod(false);
    }
  }

  const latestPayment = payments[0] ?? null;
  const razorpayPayment =
    payments.find((p) => p.payment_gateway === "razorpay") ?? null;
  const codPayment =
    payments.find((p) => p.payment_gateway === "cod") ?? null;
  const partialCod = isPartialCodOrder(order);
  const codAdvanceAmount = Number(order.cod_advance_amount ?? 0);
  const codBalanceAmount = Number(order.cod_balance_amount ?? 0);
  const codCollectibleAmount = partialCod ? codBalanceAmount : Number(order.total_amount);
  const canSettleCodBalance =
    order.payment_method === "cod" &&
    order.payment_status !== "paid" &&
    order.order_status !== "cancelled" &&
    (!partialCod || order.payment_status === "partially_paid") &&
    isOwner;
  const addr = order.shipping_address_snapshot;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/orders"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border-subtle bg-bg-primary text-ink-secondary shadow-subtle hover:bg-bg-secondary hover:text-ink-primary"
            aria-label="Back to orders"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-mono text-xl font-semibold tracking-[-0.01em] text-ink-primary">
                {order.order_number}
              </h2>
              <OrderStatusBadge status={order.order_status} />
              <PaymentStatusBadge status={order.payment_status} />
            </div>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Placed on {formatDateTime(order.created_at)} ·{" "}
              {PAYMENT_METHOD_LABELS[order.payment_method]}
            </p>
          </div>
        </div>
      </div>

      {/* Two-Column Detail Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left Column (2/3): Items + Totals + Timeline */}
        <div className="space-y-6 lg:col-span-2">
          {/* Order Items & Financial Breakdown */}
          <Card>
            <CardHeader className="border-b border-border-subtle pb-4">
              <CardTitle>Order Items ({items.length})</CardTitle>
              <CardDescription>
                Immutable purchase snapshots recorded at checkout time.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table wrapperClassName="rounded-none border-0 shadow-none">
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead align="right">Qty</TableHead>
                    <TableHead align="right">Unit Price</TableHead>
                    <TableHead align="right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => {
                    const attrEntries = Object.entries(item.variant_attributes_snapshot ?? {});
                    return (
                      <TableRow key={item.id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-md border border-border-subtle bg-bg-secondary">
                              {item.image_snapshot ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={item.image_snapshot}
                                  alt={item.product_name_snapshot}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-ink-secondary">
                                  <Package className="h-4 w-4" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="font-medium text-ink-primary">
                                {item.product_name_snapshot}
                              </p>
                              {attrEntries.length > 0 ? (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {attrEntries.map(([k, v]) => (
                                    <Badge key={k} variant="outline" size="sm">
                                      {k}: {v}
                                    </Badge>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-ink-secondary">
                          {item.sku_snapshot}
                        </TableCell>
                        <TableCell numeric>{item.quantity}</TableCell>
                        <TableCell numeric>{formatCurrency(item.unit_price, currency)}</TableCell>
                        <TableCell numeric className="font-medium">
                          {formatCurrency(item.total_price, currency)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              {/* Financial Breakdown */}
              <div className="border-t border-border-subtle bg-bg-secondary/50 px-6 py-4">
                <dl className="ml-auto max-w-xs space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <dt className="text-ink-secondary">Subtotal</dt>
                    <dd className="tabular-nums text-ink-primary">
                      {formatCurrency(order.subtotal, currency)}
                    </dd>
                  </div>
                  {order.discount_amount > 0 ? (
                    <div className="flex items-center justify-between">
                      <dt className="flex items-center gap-1.5 text-ink-secondary">
                        <span>Discount</span>
                        {order.coupon_code ? (
                          <Badge variant="accent" size="sm" className="font-mono">
                            {order.coupon_code}
                          </Badge>
                        ) : null}
                      </dt>
                      <dd className="tabular-nums text-[#15803D]">
                        -{formatCurrency(order.discount_amount, currency)}
                      </dd>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between">
                    <dt className="text-ink-secondary">Shipping</dt>
                    <dd className="tabular-nums text-ink-primary">
                      {order.shipping_charge === 0
                        ? "Free"
                        : formatCurrency(order.shipping_charge, currency)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-ink-secondary">Tax</dt>
                    <dd className="tabular-nums text-ink-primary">
                      {formatCurrency(order.tax_amount, currency)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between border-t border-border-subtle pt-2.5 text-base font-semibold">
                    <dt className="text-ink-primary">Final Total</dt>
                    <dd className="tabular-nums text-ink-primary">
                      {formatCurrency(order.total_amount, currency)}
                    </dd>
                  </div>
                  {partialCod ? (
                    <>
                      <div className="flex items-center justify-between text-xs font-medium text-accent">
                        <dt>COD Online Advance</dt>
                        <dd className="tabular-nums">
                          {formatCurrency(codAdvanceAmount, currency)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between text-xs font-semibold text-ink-primary">
                        <dt>COD Balance on Delivery</dt>
                        <dd className="tabular-nums">
                          {formatCurrency(codBalanceAmount, currency)}
                        </dd>
                      </div>
                    </>
                  ) : null}
                </dl>
              </div>
            </CardContent>
          </Card>

          {/* Order Timeline */}
          <Card>
            <CardHeader className="border-b border-border-subtle pb-4">
              <CardTitle>Order Timeline</CardTitle>
              <CardDescription>
                Chronological audit log of status changes from checkout to delivery.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-5">
              {history.length === 0 ? (
                <p className="text-sm text-ink-secondary">No status history entries recorded.</p>
              ) : (
                <ol className="relative space-y-5 border-l border-border-subtle pl-6">
                  {history.map((entry) => (
                    <li key={entry.id} className="relative">
                      <span
                        className="absolute -left-[29px] top-1 inline-flex h-3 w-3 rounded-full border-2 border-bg-primary bg-accent"
                        aria-hidden="true"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <OrderStatusBadge status={entry.new_status} size="sm" />
                          {entry.previous_status ? (
                            <span className="text-xs text-ink-secondary">
                              from {ORDER_STATUS_LABELS[entry.previous_status]}
                            </span>
                          ) : null}
                        </div>
                        <span className="text-xs tabular-nums text-ink-secondary">
                          {formatDateTime(entry.created_at)}
                        </span>
                      </div>
                      {entry.note ? (
                        <p className="mt-1.5 text-sm text-ink-primary">{entry.note}</p>
                      ) : null}
                      <p className="mt-0.5 text-xs text-ink-secondary">By {entry.actor_name}</p>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column (1/3): Status Update, Payment Info, Customer & Shipping */}
        <div className="space-y-6">
          {/* Order Status Management Card */}
          <Card>
            <CardHeader className="border-b border-border-subtle pb-4">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-accent" aria-hidden="true" />
                <CardTitle>Order Fulfillment</CardTitle>
              </div>
              <CardDescription>
                Strict lifecycle transitions with manual shipment tracking.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              {isTerminal ? (
                <Alert
                  variant={order.order_status === "delivered" ? "success" : "warning"}
                  title={
                    order.order_status === "delivered"
                      ? "Order Delivered (Terminal State)"
                      : "Order Cancelled (Terminal State)"
                  }
                  description={
                    order.order_status === "delivered"
                      ? `Delivered on ${formatDateTime(order.delivered_at)}. No further lifecycle transitions apply.`
                      : `Cancelled on ${formatDateTime(order.cancelled_at)}.${
                          order.stock_restored_at ? " Inventory stock was restored." : ""
                        }`
                  }
                />
              ) : (
                <form onSubmit={handleStatusFormSubmit} className="space-y-4">
                  <FormField label="Next Order Status" required>
                    <Select
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value as OrderStatus)}
                      options={allowedNext.map((st) => ({
                        value: st,
                        label: ORDER_STATUS_LABELS[st],
                      }))}
                    />
                  </FormField>

                  <div className="space-y-3 rounded-md border border-border-subtle bg-bg-secondary/60 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-secondary">
                      Manual Shipment Tracking
                    </p>
                    <FormField label="Courier Name">
                      <Input
                        inputSize="sm"
                        placeholder="e.g. BlueDart, Delhivery, DTDC"
                        value={courierName}
                        onChange={(e) => setCourierName(e.target.value)}
                      />
                    </FormField>
                    <FormField label="Tracking Number">
                      <Input
                        inputSize="sm"
                        placeholder="Enter tracking ID manually"
                        value={trackingNumber}
                        onChange={(e) => setTrackingNumber(e.target.value)}
                      />
                    </FormField>
                  </div>

                  <FormField label="Status Note (Optional)">
                    <Textarea
                      rows={2}
                      placeholder="Add internal or customer-visible update note..."
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </FormField>

                  <Button
                    type="submit"
                    fullWidth
                    variant={nextStatus === "cancelled" ? "danger" : "primary"}
                    loading={updatingStatus}
                    disabled={!nextStatus}
                  >
                    {nextStatus === "cancelled"
                      ? "Cancel Order & Restore Stock"
                      : nextStatus
                        ? `Update to ${ORDER_STATUS_LABELS[nextStatus]}`
                        : "Update Status"}
                  </Button>
                </form>
              )}

              {(order.courier_name || order.tracking_number) && isTerminal ? (
                <div className="rounded-md border border-border-subtle bg-bg-secondary/60 p-3 text-xs">
                  <p className="font-semibold text-ink-primary">Manual Tracking Recorded</p>
                  <p className="mt-1 text-ink-secondary">
                    Courier: <span className="text-ink-primary">{order.courier_name || "—"}</span>
                  </p>
                  <p className="text-ink-secondary">
                    Tracking:{" "}
                    <span className="font-mono text-ink-primary">
                      {order.tracking_number || "—"}
                    </span>
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Payment Information Card */}
          <Card>
            <CardHeader className="border-b border-border-subtle pb-4">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-accent" aria-hidden="true" />
                <CardTitle>Payment Information</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 pt-5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-ink-secondary">Method</span>
                <span className="font-medium text-ink-primary">
                  {PAYMENT_METHOD_LABELS[order.payment_method]}
                  {partialCod ? " (Partial Advance)" : ""}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-secondary">Status</span>
                <PaymentStatusBadge status={order.payment_status} size="sm" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-secondary">Order Total</span>
                <span className="font-semibold tabular-nums text-ink-primary">
                  {formatCurrency(order.total_amount, currency)}
                </span>
              </div>

              {partialCod ? (
                <div className="space-y-2 rounded-lg border border-accent/20 bg-accent-soft/50 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink-secondary">Online Advance (Razorpay)</span>
                    <span className="font-semibold tabular-nums text-accent">
                      {formatCurrency(codAdvanceAmount, currency)}
                      {razorpayPayment?.payment_status === "paid" ? " · Verified" : " · Pending"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink-secondary">Balance on Delivery (COD)</span>
                    <span className="font-semibold tabular-nums text-ink-primary">
                      {formatCurrency(codBalanceAmount, currency)}
                      {order.payment_status === "paid" || codPayment?.payment_status === "paid"
                        ? " · Collected"
                        : " · Due"}
                    </span>
                  </div>
                </div>
              ) : null}

              {(razorpayPayment?.gateway_order_id || latestPayment?.gateway_order_id) ? (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-secondary">Gateway Order ID</span>
                  <span className="truncate font-mono text-ink-primary">
                    {razorpayPayment?.gateway_order_id || latestPayment?.gateway_order_id}
                  </span>
                </div>
              ) : null}

              {(razorpayPayment?.gateway_payment_id || latestPayment?.gateway_payment_id) ? (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-secondary">Payment ID</span>
                  <span className="truncate font-mono text-ink-primary">
                    {razorpayPayment?.gateway_payment_id || latestPayment?.gateway_payment_id}
                  </span>
                </div>
              ) : null}

              {(codPayment?.transaction_reference || latestPayment?.transaction_reference) ? (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-secondary">Reference</span>
                  <span className="truncate font-mono text-ink-primary">
                    {codPayment?.transaction_reference || latestPayment?.transaction_reference}
                  </span>
                </div>
              ) : null}

              {latestPayment?.verified_at ? (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-secondary">Verified At</span>
                  <span className="tabular-nums text-ink-primary">
                    {formatDateTime(latestPayment.verified_at)}
                  </span>
                </div>
              ) : null}

              {order.payment_method === "razorpay" ? (
                <div className="mt-2 flex items-start gap-2 rounded-md border border-border-subtle bg-bg-secondary p-3 text-xs text-ink-secondary">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <span>
                    Online Razorpay payments are verified cryptographically via signature and
                    webhook reconciliation. Manual paid overrides are disabled.
                  </span>
                </div>
              ) : partialCod && order.payment_status === "pending" ? (
                <div className="mt-2 flex items-start gap-2 rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                  <span>
                    Awaiting verified Razorpay advance payment ({formatCurrency(codAdvanceAmount, currency)}) before COD balance collection can be marked settled.
                  </span>
                </div>
              ) : canSettleCodBalance ? (
                <div className="pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    fullWidth
                    onClick={() => {
                      setCodReference("");
                      setCodConfirmOpen(true);
                    }}
                    leftIcon={<CheckCircle2 className="h-3.5 w-3.5 text-[#15803D]" />}
                  >
                    {partialCod
                      ? `Mark COD Balance Collected (${formatCurrency(codCollectibleAmount, currency)})`
                      : "Mark COD Cash Collected"}
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Customer & Shipping Address Snapshot */}
          <Card>
            <CardHeader className="border-b border-border-subtle pb-4">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-accent" aria-hidden="true" />
                <CardTitle>Customer &amp; Delivery</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 pt-5 text-sm">
              <div>
                <p className="font-semibold text-ink-primary">{order.customer_name_snapshot}</p>
                {order.customer_phone_snapshot ? (
                  <p className="text-xs text-ink-secondary">{order.customer_phone_snapshot}</p>
                ) : null}
                {order.customer_email_snapshot ? (
                  <p className="text-xs text-ink-secondary">{order.customer_email_snapshot}</p>
                ) : null}
                {detail.customerProfile?.role === "customer" ? (
                  <Link
                    href={`/customers/${detail.customerProfile.id}`}
                    className="mt-1.5 inline-block text-xs font-medium text-accent hover:underline"
                  >
                    View Customer Profile
                  </Link>
                ) : detail.customerProfile ? (
                  <div className="mt-1.5">
                    <Badge variant="secondary" size="sm">
                      {detail.customerProfile.role === "owner"
                        ? "Owner Account (Test Order)"
                        : "Staff Account"}
                    </Badge>
                  </div>
                ) : null}
              </div>

              <div className="border-t border-border-subtle pt-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.05em] text-ink-secondary">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delivery Address</span>
                </div>
                <address className="mt-2 space-y-0.5 not-italic text-xs leading-relaxed text-ink-primary">
                  <p className="font-medium">{addr.full_name}</p>
                  <p>{addr.address_line_1}</p>
                  {addr.address_line_2 ? <p>{addr.address_line_2}</p> : null}
                  {addr.locality ? <p>{addr.locality}</p> : null}
                  <p>
                    {addr.city}, {addr.state} {addr.postal_code}
                  </p>
                  <p>{addr.country}</p>
                  <p className="pt-1 text-ink-secondary">Phone: {addr.phone}</p>
                </address>
              </div>

              {order.notes ? (
                <div className="border-t border-border-subtle pt-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.05em] text-ink-secondary">
                    Customer Order Note
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-primary">{order.notes}</p>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Cancel Order ConfirmDialog */}
      <ConfirmDialog
        open={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        onConfirm={() => executeStatusUpdate("cancelled")}
        tone="danger"
        loading={updatingStatus}
        title={`Cancel order ${order.order_number}?`}
        description="Cancelling this order is irreversible. Reserved inventory stock for all items in this order will be restored automatically once."
        confirmLabel="Cancel Order"
      />

      {/* COD Settlement Dialog with Optional Payment Reference / Receipt Note */}
      <Dialog
        open={codConfirmOpen}
        onClose={() => {
          if (!settlingCod) {
            setCodConfirmOpen(false);
            setCodReference("");
          }
        }}
        size="sm"
        title={partialCod ? "Confirm COD Balance Collection" : "Confirm Cash on Delivery Collection"}
        description={
          partialCod
            ? `Mark the remaining COD delivery balance of ${formatCurrency(codCollectibleAmount, currency)} as collected for order ${order.order_number} (${formatCurrency(codAdvanceAmount, currency)} already paid online).`
            : `Mark ${formatCurrency(order.total_amount, currency)} as collected in cash for COD order ${order.order_number}.`
        }
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={settlingCod}
              onClick={() => {
                setCodConfirmOpen(false);
                setCodReference("");
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="cod-settlement-form"
              variant="primary"
              loading={settlingCod}
            >
              Confirm Paid
            </Button>
          </>
        }
      >
        <form id="cod-settlement-form" onSubmit={handleConfirmCodCollected} className="space-y-4">
          <FormField
            label="Payment Reference / Receipt Note (Optional)"
            hint="Stored in the payment record and logged to the order audit timeline (max 120 characters)."
          >
            <Input
              maxLength={120}
              placeholder="e.g. RECEIPT-4091 or Delivery partner cash settlement"
              value={codReference}
              disabled={settlingCod}
              onChange={(e) => setCodReference(e.target.value)}
            />
          </FormField>
        </form>
      </Dialog>
    </div>
  );
}
