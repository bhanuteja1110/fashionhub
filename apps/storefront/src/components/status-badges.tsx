import {
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  type OrderStatus,
  type PaymentStatus,
} from "@spread/shared";
import { Badge, type BadgeVariant } from "@spread/ui";

const ORDER_VARIANT_MAP: Record<OrderStatus, BadgeVariant> = {
  pending: "warning",
  confirmed: "accent",
  processing: "accent",
  packed: "secondary",
  shipped: "accent",
  delivered: "success",
  cancelled: "error",
};

const PAYMENT_VARIANT_MAP: Record<PaymentStatus, BadgeVariant> = {
  unpaid: "secondary",
  pending: "warning",
  partially_paid: "accent",
  paid: "success",
  failed: "error",
  refunded: "outline",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge variant={ORDER_VARIANT_MAP[status] ?? "secondary"} dot>
      {ORDER_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <Badge variant={PAYMENT_VARIANT_MAP[status] ?? "secondary"}>
      {PAYMENT_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}
