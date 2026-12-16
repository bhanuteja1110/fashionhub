"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Alert, Button, useToast } from "@spread/ui";

export interface PaymentStatusCheckerProps {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  paymentStatus: string;
  paymentMethod: string;
}

export function PaymentStatusChecker({
  orderId,
  orderNumber,
  orderStatus,
  paymentStatus,
  paymentMethod,
}: PaymentStatusCheckerProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [checking, setChecking] = React.useState(false);
  const [statusNote, setStatusNote] = React.useState<string | null>(null);

  const shouldOfferCheck =
    (paymentStatus === "pending" || paymentStatus === "failed") &&
    orderStatus !== "delivered" &&
    (paymentMethod === "razorpay" || paymentMethod === "cod");

  if (!shouldOfferCheck) return null;

  async function handleCheckStatus() {
    if (checking) return;
    setChecking(true);
    setStatusNote(null);

    try {
      const res = await fetch(
        `/api/payments/razorpay/status?order_id=${encodeURIComponent(orderId)}`,
        { cache: "no-store" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        reconciled?: boolean;
        payment_status?: string;
        payment_in_progress?: boolean;
        needs_refund?: boolean;
        error?: string;
        warning?: string;
      };

      if (data.reconciled || data.payment_status === "paid" || data.payment_status === "partially_paid") {
        toast({
          variant: "success",
          title: `Payment confirmed for ${orderNumber}`,
          description: "Your order has been verified and confirmed.",
        });
        router.refresh();
        return;
      }

      if (data.needs_refund && data.error) {
        setStatusNote(data.error);
        return;
      }

      if (data.payment_in_progress) {
        setStatusNote(
          "Your payment is authorized with your bank and awaiting final confirmation. Please check again in a few seconds."
        );
        return;
      }

      setStatusNote(
        data.error ||
          data.warning ||
          "No completed payment was found for this order yet. If an amount was debited, it typically settles or auto-refunds shortly."
      );
    } catch {
      setStatusNote("Could not reach payment verification right now. Please try again shortly.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <Alert
      variant={paymentStatus === "failed" ? "error" : "warning"}
      title={
        paymentStatus === "failed"
          ? "Online payment was not completed"
          : "Payment confirmation in progress"
      }
      description={
        statusNote ||
        (paymentStatus === "failed"
          ? "If an amount was debited from your bank or UPI app, click Check Payment Status to verify with Razorpay before placing a new order."
          : "We are waiting for final payment confirmation from Razorpay. Click Check Payment Status to refresh the latest gateway status.")
      }
      action={
        <Button
          variant="outline"
          size="sm"
          loading={checking}
          onClick={() => void handleCheckStatus()}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Check Payment Status
        </Button>
      }
    />
  );
}
