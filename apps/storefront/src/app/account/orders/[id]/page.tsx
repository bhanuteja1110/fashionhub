import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, Clock, Truck } from "lucide-react";
import {
  canCustomerCancelOrder,
  formatCurrency,
  isPartialCodOrder,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
} from "@spread/shared";
import { CancelOrderButton } from "@/components/cancel-order-button";
import { PaymentStatusChecker } from "@/components/payment-status-checker";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/status-badges";
import { StoreImage } from "@/components/store-image";
import { getStoreSettings, getUserOrderById } from "@/lib/storefront-data";
import { getCurrentUser } from "@/lib/supabase-helpers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Order Details",
};

export default async function AccountOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) return null;

  const { id } = await params;
  const [order, settings] = await Promise.all([
    getUserOrderById(user.id, id),
    getStoreSettings(),
  ]);

  if (!order) {
    notFound();
  }

  const currency = settings.currency || "INR";
  const addr = order.shipping_address_snapshot;
  const cancellable = canCustomerCancelOrder(order.order_status);
  const partialCod = isPartialCodOrder(order);
  const codAdvanceAmount = Number(order.cod_advance_amount ?? 0);
  const codBalanceAmount = Number(order.cod_balance_amount ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-border-subtle pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/account/orders"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to orders
          </Link>
          <h1 className="mt-2 font-display spread-balance text-2xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-[26px]">
            Order {order.order_number}
          </h1>
          <p className="mt-1 text-xs text-ink-secondary">
            Placed on{" "}
            {new Date(order.created_at).toLocaleString("en-IN", {
              year: "numeric",
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <OrderStatusBadge status={order.order_status} />
          <PaymentStatusBadge status={order.payment_status} />
          {cancellable ? (
            <CancelOrderButton orderId={order.id} orderNumber={order.order_number} />
          ) : null}
        </div>
      </div>

      {(order.payment_method === "razorpay" || partialCod) &&
      (order.payment_status === "pending" || order.payment_status === "failed") ? (
        <PaymentStatusChecker
          orderId={order.id}
          orderNumber={order.order_number}
          orderStatus={order.order_status}
          paymentStatus={order.payment_status}
          paymentMethod={order.payment_method}
        />
      ) : null}

      {/* Shipment Tracking (shown ONLY when owner has recorded courier or tracking) */}
      {order.courier_name || order.tracking_number ? (
        <section className="rounded-lg border border-[#BFDBFE] bg-accent-soft p-5">
          <div className="flex items-start gap-3">
            <Truck className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
            <div className="space-y-1 text-sm">
              <h2 className="font-semibold text-[#1E3A8A]">Shipment Tracking</h2>
              {order.courier_name ? (
                <p className="text-[#1E40AF]">
                  Courier: <span className="font-medium">{order.courier_name}</span>
                </p>
              ) : null}
              {order.tracking_number ? (
                <p className="text-[#1E40AF]">
                  Tracking Number:{" "}
                  <span className="font-mono font-semibold">{order.tracking_number}</span>
                </p>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {/* Immutable Item Snapshots */}
      <section className="ffh-surface-elevated rounded-xl border border-border-subtle bg-bg-primary p-6">
        <h2 className="text-sm font-semibold text-ink-primary">Order Items</h2>
        <ul className="mt-4 divide-y divide-[#E7E9EE]">
          {order.items.map((item) => {
            const attrs = Object.entries(item.variant_attributes_snapshot ?? {});
            return (
              <li key={item.id} className="flex items-center gap-4 py-4 first:pt-0 last:pb-0">
                <div className="relative h-16 w-12 shrink-0 overflow-hidden rounded-sm border border-border-subtle bg-bg-secondary">
                  <StoreImage
                    src={item.image_snapshot}
                    alt={item.product_name_snapshot}
                    fill
                    objectPosition="top"
                    sizes="48px"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink-primary">
                    {item.product_name_snapshot}
                  </p>
                  <p className="text-xs text-ink-secondary">
                    {attrs.length > 0
                      ? attrs.map(([k, v]) => `${k}: ${v}`).join(" · ")
                      : "Standard"}{" "}
                    &middot; SKU {item.sku_snapshot}
                  </p>
                  <p className="spread-tabular mt-0.5 text-xs text-ink-secondary">
                    {formatCurrency(item.unit_price, currency)} &times; {item.quantity}
                  </p>
                </div>
                <p className="spread-tabular text-sm font-semibold text-ink-primary">
                  {formatCurrency(item.total_price, currency)}
                </p>
              </li>
            );
          })}
        </ul>

        <dl className="ml-auto mt-6 max-w-xs space-y-2 border-t border-border-subtle pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-ink-secondary">Subtotal</dt>
            <dd className="spread-tabular font-medium text-ink-primary">
              {formatCurrency(order.subtotal, currency)}
            </dd>
          </div>
          {order.discount_amount > 0 ? (
            <div className="flex justify-between text-[#15803D]">
              <dt>Discount{order.coupon_code ? ` (${order.coupon_code})` : ""}</dt>
              <dd className="spread-tabular font-medium">
                &minus;{formatCurrency(order.discount_amount, currency)}
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between">
            <dt className="text-ink-secondary">Shipping</dt>
            <dd className="spread-tabular font-medium text-ink-primary">
              {order.shipping_charge === 0
                ? "Free"
                : formatCurrency(order.shipping_charge, currency)}
            </dd>
          </div>
          {order.tax_amount > 0 ? (
            <div className="flex justify-between">
              <dt className="text-ink-secondary">Tax</dt>
              <dd className="spread-tabular font-medium text-ink-primary">
                {formatCurrency(order.tax_amount, currency)}
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between border-t border-border-subtle pt-2.5 text-base font-semibold text-ink-primary">
            <dt>Total</dt>
            <dd className="spread-tabular">{formatCurrency(order.total_amount, currency)}</dd>
          </div>
          {partialCod ? (
            <>
              <div className="flex justify-between text-xs font-medium text-accent">
                <dt>Online Advance Paid</dt>
                <dd className="spread-tabular">
                  {formatCurrency(codAdvanceAmount, currency)}
                </dd>
              </div>
              <div className="flex justify-between text-xs font-semibold text-ink-primary">
                <dt>
                  {order.payment_status === "paid"
                    ? "COD Balance (Collected)"
                    : "COD Balance Payable on Delivery"}
                </dt>
                <dd className="spread-tabular">
                  {formatCurrency(codBalanceAmount, currency)}
                </dd>
              </div>
            </>
          ) : null}
        </dl>
      </section>

      {/* Delivery Address Snapshot & Payment Details */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section className="ffh-surface-elevated rounded-xl border border-border-subtle bg-bg-primary p-6">
          <h2 className="text-sm font-semibold text-ink-primary">Delivery Address</h2>
          <div className="mt-3 text-sm leading-relaxed text-ink-secondary">
            <p className="font-medium text-ink-primary">{addr.full_name}</p>
            <p>{addr.phone}</p>
            <p className="mt-1">
              {addr.address_line_1}
              {addr.address_line_2 ? `, ${addr.address_line_2}` : ""}
              {addr.locality ? `, ${addr.locality}` : ""}
              <br />
              {addr.city}, {addr.state} — {addr.postal_code}
              <br />
              {addr.country}
            </p>
          </div>
        </section>

        <section className="ffh-surface-elevated rounded-xl border border-border-subtle bg-bg-primary p-6">
          <h2 className="text-sm font-semibold text-ink-primary">Payment Details</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-ink-secondary">Method</dt>
              <dd className="font-medium text-ink-primary">
                {PAYMENT_METHOD_LABELS[order.payment_method] ?? order.payment_method}
                {partialCod ? " (Partial Advance)" : ""}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-secondary">Status</dt>
              <dd>
                <PaymentStatusBadge status={order.payment_status} />
              </dd>
            </div>
            {partialCod ? (
              <div className="mt-2 rounded-lg border border-accent/20 bg-accent-soft/55 p-3 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-ink-secondary">Online Advance</span>
                  <span className="spread-tabular font-semibold text-accent">
                    {formatCurrency(codAdvanceAmount, currency)}
                  </span>
                </div>
                <div className="mt-1 flex justify-between gap-2">
                  <span className="text-ink-secondary">
                    {order.payment_status === "paid" ? "COD Balance Paid" : "Due on Delivery"}
                  </span>
                  <span className="spread-tabular font-semibold text-ink-primary">
                    {formatCurrency(codBalanceAmount, currency)}
                  </span>
                </div>
              </div>
            ) : null}
            {order.payments
              .filter((p) => p.transaction_reference || p.gateway_payment_id)
              .map((p) => (
                <div key={p.id} className="flex justify-between gap-2">
                  <dt className="text-ink-secondary">
                    {p.payment_gateway === "razorpay" ? "Razorpay Ref" : "COD Ref"}
                  </dt>
                  <dd className="truncate font-mono text-xs text-ink-primary">
                    {p.transaction_reference || p.gateway_payment_id}
                  </dd>
                </div>
              ))}
            {order.notes ? (
              <div className="border-t border-border-subtle pt-2">
                <dt className="text-xs text-ink-secondary">Order Notes</dt>
                <dd className="mt-0.5 text-xs text-ink-primary">{order.notes}</dd>
              </div>
            ) : null}
          </dl>
        </section>
      </div>

      {/* Full Order Status Timeline */}
      <section className="ffh-surface-elevated rounded-xl border border-border-subtle bg-bg-primary p-6">
        <h2 className="text-sm font-semibold text-ink-primary">Order Timeline</h2>
        {order.status_history.length > 0 ? (
          <ol className="mt-4 space-y-4">
            {order.status_history.map((entry, idx) => {
              const isLatest = idx === order.status_history.length - 1;
              return (
                <li key={entry.id} className="flex items-start gap-3">
                  <span
                    className={
                      isLatest
                        ? "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"
                        : "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-bg-secondary text-ink-secondary"
                    }
                  >
                    {isLatest ? (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-ink-primary">
                        {ORDER_STATUS_LABELS[entry.new_status] ?? entry.new_status}
                      </p>
                      <time className="text-xs text-ink-secondary">
                        {new Date(entry.created_at).toLocaleString("en-IN", {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </time>
                    </div>
                    {entry.note ? (
                      <p className="mt-0.5 text-xs text-ink-secondary">{entry.note}</p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="mt-3 text-sm text-ink-secondary">
            Current status: {ORDER_STATUS_LABELS[order.order_status]}.
          </p>
        )}
      </section>
    </div>
  );
}
