"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, TicketPercent, Trash2 } from "lucide-react";
import {
  couponSchema,
  formatCurrency,
  type Coupon,
  type DiscountType,
} from "@spread/shared";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Dialog,
  EmptyState,
  FormField,
  Input,
  Select,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useToast,
} from "@spread/ui";
import {
  formatDate,
  formatNumber,
  fromDatetimeLocalValue,
  toDatetimeLocalValue,
} from "@/lib/format";

interface CouponFormState {
  code: string;
  discount_type: DiscountType;
  discount_value: string;
  minimum_purchase: string;
  maximum_discount: string;
  start_at: string;
  expires_at: string;
  usage_limit: string;
  per_customer_limit: string;
  is_active: boolean;
}

const EMPTY_COUPON: CouponFormState = {
  code: "",
  discount_type: "percentage",
  discount_value: "10",
  minimum_purchase: "0",
  maximum_discount: "",
  start_at: "",
  expires_at: "",
  usage_limit: "",
  per_customer_limit: "1",
  is_active: true,
};

function getCouponScheduleBadge(coupon: Coupon): { label: string; variant: "success" | "warning" | "error" | "secondary" } {
  if (!coupon.is_active) return { label: "Inactive", variant: "secondary" };
  const now = Date.now();
  if (coupon.start_at && new Date(coupon.start_at).getTime() > now) {
    return { label: "Scheduled", variant: "warning" };
  }
  if (coupon.expires_at && new Date(coupon.expires_at).getTime() <= now) {
    return { label: "Expired", variant: "error" };
  }
  if (coupon.usage_limit != null && coupon.usage_count >= coupon.usage_limit) {
    return { label: "Exhausted", variant: "error" };
  }
  return { label: "Active", variant: "success" };
}

export function CouponsClient({
  initialCoupons,
  currency,
  canMutate,
}: {
  initialCoupons: Coupon[];
  currency: string;
  canMutate: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [coupons, setCoupons] = React.useState<Coupon[]>(initialCoupons);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Coupon | null>(null);
  const [form, setForm] = React.useState<CouponFormState>(EMPTY_COUPON);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<Coupon | null>(null);

  React.useEffect(() => {
    setCoupons(initialCoupons);
  }, [initialCoupons]);

  const stats = React.useMemo(() => {
    let active = 0;
    let redemptions = 0;
    for (const c of coupons) {
      redemptions += c.usage_count;
      if (getCouponScheduleBadge(c).label === "Active") active += 1;
    }
    return { total: coupons.length, active, redemptions };
  }, [coupons]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_COUPON);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(coupon: Coupon) {
    setEditing(coupon);
    setForm({
      code: coupon.code,
      discount_type: coupon.discount_type,
      discount_value: String(coupon.discount_value),
      minimum_purchase: String(coupon.minimum_purchase),
      maximum_discount: coupon.maximum_discount != null ? String(coupon.maximum_discount) : "",
      start_at: toDatetimeLocalValue(coupon.start_at),
      expires_at: toDatetimeLocalValue(coupon.expires_at),
      usage_limit: coupon.usage_limit != null ? String(coupon.usage_limit) : "",
      per_customer_limit: String(coupon.per_customer_limit),
      is_active: coupon.is_active,
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setFormError(null);

    const candidate = {
      code: form.code.trim().toUpperCase(),
      discount_type: form.discount_type,
      discount_value: Number(form.discount_value),
      minimum_purchase: Number(form.minimum_purchase || 0),
      maximum_discount:
        form.discount_type === "percentage" && form.maximum_discount.trim()
          ? Number(form.maximum_discount)
          : null,
      start_at: fromDatetimeLocalValue(form.start_at),
      expires_at: fromDatetimeLocalValue(form.expires_at),
      usage_limit: form.usage_limit.trim() ? Number(form.usage_limit) : null,
      per_customer_limit: Number(form.per_customer_limit || 1),
      is_active: form.is_active,
    };

    const parsed = couponSchema.safeParse(candidate);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || "Invalid coupon configuration.");
      return;
    }

    setSaving(true);
    try {
      const endpoint = editing ? `/api/coupons/${editing.id}` : "/api/coupons";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        coupon?: Coupon;
      };
      if (!res.ok) {
        throw new Error(data.error || "Failed to save coupon.");
      }

      if (data.coupon) {
        const savedCoupon = data.coupon;
        setCoupons((prev) =>
          prev.some((c) => c.id === savedCoupon.id)
            ? prev.map((c) => (c.id === savedCoupon.id ? savedCoupon : c))
            : [savedCoupon, ...prev]
        );
      } else {
        router.refresh();
      }

      toast({
        variant: "success",
        title: editing ? "Coupon updated" : "Coupon created",
        description: `Code ${parsed.data.code} is ready for checkout.`,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Network error — could not save coupon."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(coupon: Coupon, nextActive: boolean) {
    if (busyId) return;
    setBusyId(coupon.id);
    const prevActive = coupon.is_active;
    setCoupons((prev) =>
      prev.map((c) => (c.id === coupon.id ? { ...c, is_active: nextActive } : c))
    );
    try {
      const res = await fetch(`/api/coupons/${coupon.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: nextActive }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to toggle coupon.");
    } catch (err) {
      setCoupons((prev) =>
        prev.map((c) => (c.id === coupon.id ? { ...c, is_active: prevActive } : c))
      );
      toast({
        variant: "error",
        title: "Update failed",
        description:
          err instanceof Error
            ? err.message
            : "Network error — could not update coupon status.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || busyId) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await fetch(`/api/coupons/${deleteTarget.id}`, { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to delete coupon.");

      setCoupons((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      toast({
        variant: "success",
        title: "Coupon deleted",
        description: `Coupon ${deleteTarget.code} has been removed.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      toast({
        variant: "error",
        title: "Delete failed",
        description:
          err instanceof Error
            ? err.message
            : "Network error — could not delete coupon.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink-primary">
            Coupons &amp; Discounts
          </h2>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Manage promotional discount codes validated server-side during checkout.
          </p>
        </div>

        {canMutate ? (
          <Button onClick={openCreate} leftIcon={<Plus className="h-4 w-4" />}>
            Create Coupon
          </Button>
        ) : null}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card padding="sm">
          <p className="text-xs font-medium text-ink-secondary">Total Coupons</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-ink-primary">
            {formatNumber(stats.total)}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-medium text-ink-secondary">Currently Active</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-[#15803D]">
            {formatNumber(stats.active)}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-medium text-ink-secondary">Total Redemptions</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-ink-primary">
            {formatNumber(stats.redemptions)}
          </p>
        </Card>
      </div>

      {coupons.length === 0 ? (
        <EmptyState
          icon={<TicketPercent className="h-5 w-5" />}
          title="No coupons created yet"
          description="Create percentage or fixed-amount promo codes with minimum purchase and redemption limits."
          action={
            canMutate ? (
              <Button onClick={openCreate} leftIcon={<Plus className="h-4 w-4" />}>
                Create First Coupon
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Discount</TableHead>
              <TableHead align="right">Min Purchase</TableHead>
              <TableHead align="right">Usage</TableHead>
              <TableHead>Validity Window</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Enabled</TableHead>
              {canMutate ? <TableHead align="right">Actions</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {coupons.map((coupon) => {
              const status = getCouponScheduleBadge(coupon);
              return (
                <TableRow key={coupon.id}>
                  <TableCell>
                    <span className="rounded-sm border border-border-subtle bg-bg-secondary px-2 py-1 font-mono text-xs font-semibold text-ink-primary">
                      {coupon.code}
                    </span>
                  </TableCell>
                  <TableCell>
                    <p className="font-medium tabular-nums text-ink-primary">
                      {coupon.discount_type === "percentage"
                        ? `${coupon.discount_value}% OFF`
                        : `${formatCurrency(coupon.discount_value, currency)} OFF`}
                    </p>
                    {coupon.discount_type === "percentage" && coupon.maximum_discount != null ? (
                      <p className="text-xs tabular-nums text-ink-secondary">
                        Max {formatCurrency(coupon.maximum_discount, currency)}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell numeric>
                    {coupon.minimum_purchase > 0
                      ? formatCurrency(coupon.minimum_purchase, currency)
                      : "None"}
                  </TableCell>
                  <TableCell numeric>
                    <span className="font-medium text-ink-primary">{coupon.usage_count}</span>
                    <span className="text-ink-secondary">
                      {" "}
                      / {coupon.usage_limit != null ? coupon.usage_limit : "∞"}
                    </span>
                    <p className="text-[11px] text-ink-secondary">
                      {coupon.per_customer_limit} / customer
                    </p>
                  </TableCell>
                  <TableCell className="text-xs text-ink-secondary">
                    {coupon.start_at || coupon.expires_at ? (
                      <>
                        <span>{coupon.start_at ? formatDate(coupon.start_at) : "Immediate"}</span>
                        <span> → </span>
                        <span>{coupon.expires_at ? formatDate(coupon.expires_at) : "No expiry"}</span>
                      </>
                    ) : (
                      "Always valid"
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={status.variant} size="sm" dot>
                      {status.label}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Switch
                      size="sm"
                      checked={coupon.is_active}
                      disabled={!canMutate || busyId === coupon.id}
                      onCheckedChange={(checked) => void handleToggleActive(coupon, checked)}
                      aria-label={`Toggle coupon ${coupon.code}`}
                    />
                  </TableCell>
                  {canMutate ? (
                    <TableCell align="right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => openEdit(coupon)}
                          aria-label={`Edit ${coupon.code}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-[#DC2626] hover:bg-[#FEF2F2]"
                          onClick={() => setDeleteTarget(coupon)}
                          aria-label={`Delete ${coupon.code}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      {/* Create / Edit Coupon Modal */}
      <Dialog
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        size="md"
        title={editing ? `Edit Coupon — ${editing.code}` : "Create Discount Coupon"}
        description="Configure discount rules, eligibility thresholds, and validity schedule."
        footer={
          <>
            <Button variant="outline" disabled={saving} onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="coupon-form" loading={saving}>
              {editing ? "Save Changes" : "Create Coupon"}
            </Button>
          </>
        }
      >
        <form id="coupon-form" onSubmit={handleSave} className="space-y-4">
          {formError ? <Alert variant="error" description={formError} /> : null}

          <FormField
            label="Coupon Code"
            required
            hint="Letters, numbers, hyphens, and underscores. Automatically uppercased."
          >
            <Input
              className="font-mono uppercase"
              placeholder="WELCOME15"
              value={form.code}
              onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Discount Type" required>
              <Select
                value={form.discount_type}
                onChange={(e) =>
                  setForm((p) => ({ ...p, discount_type: e.target.value as DiscountType }))
                }
                options={[
                  { value: "percentage", label: "Percentage (%)" },
                  { value: "fixed", label: `Fixed Amount (${currency})` },
                ]}
              />
            </FormField>

            <FormField
              label={form.discount_type === "percentage" ? "Discount %" : `Discount (${currency})`}
              required
            >
              <Input
                type="number"
                min="0.01"
                max={form.discount_type === "percentage" ? "100" : undefined}
                step="0.01"
                value={form.discount_value}
                onChange={(e) => setForm((p) => ({ ...p, discount_value: e.target.value }))}
              />
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={`Minimum Purchase (${currency})`}>
              <Input
                type="number"
                min="0"
                step="1"
                value={form.minimum_purchase}
                onChange={(e) => setForm((p) => ({ ...p, minimum_purchase: e.target.value }))}
              />
            </FormField>

            {form.discount_type === "percentage" ? (
              <FormField label={`Maximum Discount Cap (${currency})`} hint="Leave empty for no cap.">
                <Input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="Optional"
                  value={form.maximum_discount}
                  onChange={(e) => setForm((p) => ({ ...p, maximum_discount: e.target.value }))}
                />
              </FormField>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Start Date & Time (Optional)">
              <Input
                type="datetime-local"
                value={form.start_at}
                onChange={(e) => setForm((p) => ({ ...p, start_at: e.target.value }))}
              />
            </FormField>
            <FormField label="Expiry Date & Time (Optional)">
              <Input
                type="datetime-local"
                value={form.expires_at}
                onChange={(e) => setForm((p) => ({ ...p, expires_at: e.target.value }))}
              />
            </FormField>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Global Usage Limit" hint="Leave empty for unlimited uses.">
              <Input
                type="number"
                min="1"
                step="1"
                placeholder="Unlimited"
                value={form.usage_limit}
                onChange={(e) => setForm((p) => ({ ...p, usage_limit: e.target.value }))}
              />
            </FormField>

            <FormField label="Per-Customer Limit" required>
              <Input
                type="number"
                min="1"
                step="1"
                value={form.per_customer_limit}
                onChange={(e) => setForm((p) => ({ ...p, per_customer_limit: e.target.value }))}
              />
            </FormField>
          </div>

          <Switch
            checked={form.is_active}
            onCheckedChange={(checked) => setForm((p) => ({ ...p, is_active: checked }))}
            label="Coupon is Active"
            description="Only active coupons within their validity window can be applied at checkout."
          />
        </form>
      </Dialog>

      {/* Delete ConfirmDialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        tone="danger"
        loading={Boolean(deleteTarget && busyId === deleteTarget.id)}
        title="Delete coupon?"
        description={
          deleteTarget
            ? `Permanently delete coupon "${deleteTarget.code}"? Past order discount records remain intact.`
            : undefined
        }
        confirmLabel="Delete Coupon"
      />
    </div>
  );
}
