import {
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  type OrderStatus,
  type PaymentStatus,
  type ProductStatus,
  type StockStatus,
} from "@spread/shared";
import { Badge } from "@spread/ui";
import {
  getOrderStatusBadgeVariant,
  getPaymentStatusBadgeVariant,
  getProductStatusBadgeVariant,
  getProductStatusLabel,
  getStockStatusBadgeVariant,
  getStockStatusLabel,
} from "@/lib/format";

export function OrderStatusBadge({
  status,
  size = "md",
}: {
  status: OrderStatus;
  size?: "sm" | "md";
}) {
  return (
    <Badge variant={getOrderStatusBadgeVariant(status)} size={size} dot>
      {ORDER_STATUS_LABELS[status]}
    </Badge>
  );
}

export function PaymentStatusBadge({
  status,
  size = "md",
}: {
  status: PaymentStatus;
  size?: "sm" | "md";
}) {
  return (
    <Badge variant={getPaymentStatusBadgeVariant(status)} size={size}>
      {PAYMENT_STATUS_LABELS[status]}
    </Badge>
  );
}

export function ProductStatusBadge({
  status,
  size = "md",
}: {
  status: ProductStatus;
  size?: "sm" | "md";
}) {
  return (
    <Badge variant={getProductStatusBadgeVariant(status)} size={size} dot>
      {getProductStatusLabel(status)}
    </Badge>
  );
}

export function StockStatusBadge({
  status,
  size = "md",
}: {
  status: StockStatus;
  size?: "sm" | "md";
}) {
  return (
    <Badge variant={getStockStatusBadgeVariant(status)} size={size} dot>
      {getStockStatusLabel(status)}
    </Badge>
  );
}
