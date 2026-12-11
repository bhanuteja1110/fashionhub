"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { XCircle } from "lucide-react";
import { Button, ConfirmDialog, FormField, Textarea, useToast } from "@spread/ui";

export function CancelOrderButton({
  orderId,
  orderNumber,
}: {
  orderId: string;
  orderNumber: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  const handleConfirm = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: reason.trim() || "Cancelled by customer",
        }),
      });
      const data = (await res.json()) as { error?: string };

      if (!res.ok) {
        toast({
          variant: "error",
          title: "Unable to cancel order",
          description: data.error ?? "This order can no longer be cancelled.",
        });
        return;
      }

      toast({
        variant: "success",
        title: `Order ${orderNumber} cancelled`,
        description: "Inventory has been safely restored.",
      });
      setOpen(false);
      router.refresh();
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Please try again.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        leftIcon={<XCircle className="h-4 w-4 text-[#DC2626]" />}
        onClick={() => setOpen(true)}
        className="border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2]"
      >
        Cancel Order
      </Button>

      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={handleConfirm}
        tone="danger"
        title={`Cancel order ${orderNumber}?`}
        description="This action cannot be undone. Reserved stock will be released automatically."
        confirmLabel="Yes, Cancel Order"
        loading={loading}
      >
        <FormField
          label="Cancellation Reason (Optional)"
          hint="Let us know why you are cancelling."
        >
          <Textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Changed mind, ordered wrong size..."
          />
        </FormField>
      </ConfirmDialog>
    </>
  );
}
