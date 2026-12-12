import type {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductStatus,
  StockStatus,
} from "@spread/shared";
import type { BadgeVariant } from "@spread/ui";

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return new Intl.NumberFormat("en-IN").format(value);
}

export function getOrderStatusBadgeVariant(status: OrderStatus): BadgeVariant {
  switch (status) {
    case "pending":
      return "warning";
    case "confirmed":
      return "accent";
    case "processing":
      return "accent";
    case "packed":
      return "secondary";
    case "shipped":
      return "accent";
    case "delivered":
      return "success";
    case "cancelled":
      return "error";
    default:
      return "secondary";
  }
}

export function getPaymentStatusBadgeVariant(status: PaymentStatus): BadgeVariant {
  switch (status) {
    case "paid":
      return "success";
    case "partially_paid":
      return "accent";
    case "pending":
      return "warning";
    case "unpaid":
      return "secondary";
    case "failed":
      return "error";
    case "refunded":
      return "outline";
    default:
      return "secondary";
  }
}

export function getProductStatusBadgeVariant(status: ProductStatus): BadgeVariant {
  switch (status) {
    case "published":
      return "success";
    case "draft":
      return "warning";
    case "archived":
      return "secondary";
    default:
      return "secondary";
  }
}

export function getStockStatusBadgeVariant(status: StockStatus): BadgeVariant {
  switch (status) {
    case "in_stock":
      return "success";
    case "low_stock":
      return "warning";
    case "out_of_stock":
      return "error";
    default:
      return "secondary";
  }
}

export function getStockStatusLabel(status: StockStatus): string {
  switch (status) {
    case "in_stock":
      return "In Stock";
    case "low_stock":
      return "Low Stock";
    case "out_of_stock":
      return "Out of Stock";
    default:
      return status;
  }
}

export function getProductStatusLabel(status: ProductStatus): string {
  switch (status) {
    case "published":
      return "Published";
    case "draft":
      return "Draft";
    case "archived":
      return "Archived";
    default:
      return status;
  }
}

export function getPaymentMethodShortLabel(method: PaymentMethod): string {
  return method === "cod" ? "COD" : "Razorpay";
}

export function getErrorMessage(error: unknown, fallback = "Something went wrong."): string {
  if (typeof error === "string" && error.trim()) return error;
  if (error instanceof Error && error.message.trim()) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof (error as { message: unknown }).message === "string"
  ) {
    return (error as { message: string }).message;
  }
  return fallback;
}

export function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDatetimeLocalValue(val: string | null | undefined): string | null {
  if (!val || !val.trim()) return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}
