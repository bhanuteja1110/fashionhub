import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlertCircle, CheckCircle2, Clock, Package, Truck } from "lucide-react";
import {
  createSupabaseAdminClient,
  formatCurrency,
  isPartialCodOrder,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
  PAYMENT_METHOD_LABELS,
} from "@spread/shared";
import { Alert, buttonVariants } from "@spread/ui";
import { PaymentStatusChecker } from "@/components/payment-status-checker";
import { OrderStatusBadge, PaymentStatusBadge } from "@/components/status-badges";
import { StoreImage } from "@/components/store-image";
import {
  getGuestOrderById,
  getVerifiedGuestOrderAccess,
} from "@/lib/guest-order-access";
import { getStoreSettings, getUserOrderById } from "@/lib/storefront-data";
import { getCurrentUser } from "@/lib/supabase-helpers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Order Confirmation",
  robots: { index: false, follow: false },
};

export default async function OrderConfirmationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isSupabaseConfigured()) {
    return (
      <div className="spread-container py-14">
        <Alert
          variant="info"
          title="Store backend not configured"
          description="Connect Supabase to view verified order confirmations."
        />
      </div>
    );
  }

  const { id } = await params;
  const user = await getCurrentUser();
  const guestAccess = !user ? await getVerifiedGuestOrderAccess(id) : null;

  if (!user && !guestAccess) {
    redirect(`/login?next=${encodeURIComponent(`/order-confirmation/${id}`)}`);
  }

  const [order, settings] = await Promise.all([
    user
      ? getUserOrderById(user.id, id)
      : guestAccess && isSupabaseAdminConfigured()
        ? getGuestOrderById(createSupabaseAdminClient(), id, guestAccess.userId)
        : Promise.resolve(null),
    getStoreSettings(),
  ]);

  if (!order) {
    notFound();
  }

  const isGuestView = !user;

  const currency = settings.currency || "INR";
  const addr = order.shipping_address_snapshot;
  const partialCod = isPartialCodOrder(order);
  const codAdvanceAmount = Number(order.cod_advance_amount ?? 0);
  const codBalanceAmount = Number(order.cod_balance_amount ?? 0);
  const isCancelled = order.order_status === "cancelled";
  const isAwaitingOnlinePayment =
    !isCancelled &&
    (order.payment_method === "razorpay" || partialCod) &&
    order.payment_status === "pending";

  const statusHeading = isCancelled
    ? {
        eyebrow: "Order Cancelled",
        eyebrowClass: "text-[#B91C1C]",
        badgeClass: "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]",
        title: `Order ${order.order_number} was not completed`,
        subtitle: `Status for order ${order.order_number} is currently cancelled.`,
        icon: <AlertCircle className="h-6 w-6" aria-hidden="true" />,
      }
    : isAwaitingOnlinePayment
      ? {
          eyebrow: "Payment Pending",
          eyebrowClass: "text-[#B45309]",
          badgeClass: "border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]",
          title: `Awaiting confirmation, ${order.customer_name_snapshot}`,
          subtitle: `Order ${order.order_number} is reserved while we confirm your online payment.`,
          icon: <Clock className="h-6 w-6" aria-hidden="true" />,
        }
      : {
          eyebrow: "Order Confirmed",
          eyebrowClass: "text-[#15803D]",
          badgeClass: "border-[#BBF7D0] bg-[#F0FDF4] text-[#16A34A]",
          title: `Thank you, ${order.customer_name_snapshot}`,
          subtitle: `Order ${order.order_number} has been confirmed.`,
          icon: <CheckCircle2 className="h-6 w-6" aria-hidden="true" />,
        };

  return (
    <div className="spread-container max-w-4xl py-10 lg:py-14">
      <div className="rounded-2xl border border-[#C7DAFA] bg-bg-primary p-6 shadow-floating ring-1 ring-inset ring-white/80 sm:p-8">
        <div className="flex flex-col items-start gap-4 border-b border-border-subtle pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border ${statusHeading.badgeClass}`}
            >
              {statusHeading.icon}
            </div>
            <div>
              <p
                className={`text-xs font-semibold uppercase tracking-[0.08em] ${statusHeading.eyebrowClass}`}
              >
                {statusHeading.eyebrow}
              </p>
              <h1 className="mt-1 font-display spread-balance text-2xl font-semibold tracking-[-0.03em] text-ink-primary">
                {statusHeading.title}
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">{statusHeading.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <OrderStatusBadge status={order.order_status} />
            <PaymentStatusBadge status={order.payment_status} />
          </div>
        </div>

        {(order.payment_method === "razorpay" || partialCod) &&
        (order.payment_status === "pending" || order.payment_status === "failed") ? (
          <div className="mt-6">
            <PaymentStatusChecker
              orderId={order.id}
              orderNumber={order.order_number}
              orderStatus={order.order_status}
              paymentStatus={order.payment_status}
              paymentMethod={order.payment_method}
            />
          </div>
        ) : null}

        {/* Order Metadata */}
        <div className="grid grid-cols-1 gap-6 border-b border-border-subtle py-6 sm:grid-cols-2">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-secondary">
              Delivery Address
            </h2>
            <div className="mt-2 text-sm leading-relaxed text-ink-primary">
              <p className="font-medium">{addr.full_name}</p>
              <p className="text-ink-secondary">{addr.phone}</p>
              <p className="mt-1 text-ink-secondary">
                {addr.address_line_1}
                {addr.address_line_2 ? `, ${addr.address_line_2}` : ""}
                {addr.locality ? `, ${addr.locality}` : ""}
                <br />
                {addr.city}, {addr.state} — {addr.postal_code}
                <br />
                {addr.country}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-secondary">
                Payment Details
              </h2>
              <p className="mt-1.5 text-sm font-medium text-ink-primary">
                {PAYMENT_METHOD_LABELS[order.payment_method] ?? order.payment_method}
                {partialCod ? " (Partial Advance)" : ""}
              </p>
              {partialCod ? (
                <p className="mt-1 text-xs text-ink-secondary">
                  {order.payment_status === "paid" || order.payment_status === "partially_paid"
                    ? "Online advance verified; remaining balance payable in cash or UPI on delivery."
                    : "Requires online advance payment to confirm order."}
                </p>
              ) : null}
            </div>

            {settings.expected_delivery_text ? (
              <div className="flex items-center gap-2 rounded-md border border-border-subtle bg-bg-secondary px-3.5 py-2.5 text-xs text-ink-primary">
                <Truck className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <span>Expected delivery: {settings.expected_delivery_text}</span>
              </div>
            ) : null}
          </div>
        </div>

        {/* Items */}
        <div className="border-b border-border-subtle py-6">
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-[0.06em] text-ink-secondary">
            Items Ordered
          </h2>
          <ul className="divide-y divide-[#E7E9EE]">
            {order.items.map((item) => {
              const attrs = Object.entries(item.variant_attributes_snapshot ?? {});
              return (
                <li key={item.id} className="flex items-center gap-4 py-3.5 first:pt-0 last:pb-0">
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
                        : item.sku_snapshot}{" "}
                      &middot; Qty {item.quantity}
                    </p>
                  </div>
                  <p className="spread-tabular text-sm font-semibold text-ink-primary">
                    {formatCurrency(item.total_price, currency)}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Price Breakdown */}
        <dl className="ml-auto mt-6 max-w-xs space-y-2 text-sm">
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
                <dt>Advance Paid Online</dt>
                <dd className="spread-tabular">
                  {formatCurrency(codAdvanceAmount, currency)}
                </dd>
              </div>
              <div className="flex justify-between text-xs font-semibold text-ink-primary">
                <dt>Balance on Delivery (COD)</dt>
                <dd className="spread-tabular">
                  {formatCurrency(codBalanceAmount, currency)}
                </dd>
              </div>
            </>
          ) : null}
        </dl>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          {!isGuestView ? (
            <Link
              href={`/account/orders/${order.id}`}
              className={buttonVariants({ variant: "primary", size: "md" })}
            >
              <Package className="h-4 w-4" aria-hidden="true" />
              View Order Details
            </Link>
          ) : (
            <Link
              href="/shop"
              className={buttonVariants({ variant: "primary", size: "md" })}
            >
              Continue Shopping
            </Link>
          )}
          {!isGuestView ? (
            <Link
              href="/shop"
              className={buttonVariants({ variant: "outline", size: "md" })}
            >
              Continue Shopping
            </Link>
          ) : (
            <Link
              href="/login?next=/account/orders"
              className={buttonVariants({ variant: "outline", size: "md" })}
            >
              <Package className="h-4 w-4" aria-hidden="true" />
              Sign In to Track Future Orders
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
