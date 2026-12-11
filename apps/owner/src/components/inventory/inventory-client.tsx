"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Boxes,
  History,
  Minus,
  Package,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import {
  validateInventoryAdjustment,
  type StockStatus,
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
  Pagination,
  Select,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  useToast,
} from "@spread/ui";
import { ProductStatusBadge, StockStatusBadge } from "@/components/common/status-badge";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { InventoryPageData, InventoryStockRow } from "@/lib/owner-data";

type AdjustMode = "increase" | "decrease" | "set";

const REASON_PRESETS = [
  "New stock received",
  "Damaged inventory",
  "Cycle count correction",
  "Returned item restock",
];

const PAGE_SIZE = 20;

export function InventoryClient({
  initialData,
  canMutate,
}: {
  initialData: InventoryPageData;
  canMutate: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [stockRows, setStockRows] = React.useState(initialData.stockRows);
  const [adjustments, setAdjustments] = React.useState(initialData.adjustments);

  const [search, setSearch] = React.useState("");
  const [stockFilter, setStockFilter] = React.useState<"all" | StockStatus>("all");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [includeArchived, setIncludeArchived] = React.useState(false);
  const [page, setPage] = React.useState(1);

  // Adjustment modal state
  const [selectedRow, setSelectedRow] = React.useState<InventoryStockRow | null>(null);
  const [mode, setMode] = React.useState<AdjustMode>("increase");
  const [quantityInput, setQuantityInput] = React.useState("1");
  const [reason, setReason] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [modalError, setModalError] = React.useState<string | null>(null);
  const [downwardConfirmOpen, setDownwardConfirmOpen] = React.useState(false);

  React.useEffect(() => {
    setStockRows(initialData.stockRows);
    setAdjustments(initialData.adjustments);
  }, [initialData]);

  const archivedCount = React.useMemo(
    () => stockRows.filter((row) => row.productStatus === "archived").length,
    [stockRows]
  );

  // Active (non-archived) KPI counts — matches Dashboard low-stock alert semantics
  const summary = React.useMemo(() => {
    let total = 0;
    let inStock = 0;
    let lowStock = 0;
    let outOfStock = 0;
    for (const row of stockRows) {
      if (row.productStatus === "archived") continue;
      total += 1;
      if (row.stockStatus === "in_stock") inStock += 1;
      else if (row.stockStatus === "low_stock") lowStock += 1;
      else outOfStock += 1;
    }
    return { total, inStock, lowStock, outOfStock };
  }, [stockRows]);

  const filteredStock = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockRows.filter((row) => {
      if (!includeArchived && row.productStatus === "archived") return false;
      if (q) {
        const hit =
          row.productName.toLowerCase().includes(q) ||
          row.variantTitle.toLowerCase().includes(q) ||
          row.sku.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (stockFilter !== "all" && row.stockStatus !== stockFilter) return false;
      if (categoryFilter !== "all" && row.categoryId !== categoryFilter) return false;
      return true;
    });
  }, [stockRows, search, stockFilter, categoryFilter, includeArchived]);

  const totalPages = Math.max(1, Math.ceil(filteredStock.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredStock.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  React.useEffect(() => {
    setPage(1);
  }, [search, stockFilter, categoryFilter, includeArchived]);

  function openAdjustModal(row: InventoryStockRow) {
    setSelectedRow(row);
    setMode("increase");
    setQuantityInput("1");
    setReason("");
    setModalError(null);
    setDownwardConfirmOpen(false);
  }

  // Compute signed delta & resulting stock cleanly
  const computedAdjustment = React.useMemo(() => {
    if (!selectedRow) return null;
    const raw = Number(quantityInput);
    if (!Number.isFinite(raw) || !Number.isInteger(raw)) {
      return { valid: false as const, error: "Enter a whole number.", delta: 0, newStock: selectedRow.stockQuantity };
    }

    let delta = 0;
    if (mode === "increase") {
      if (raw <= 0) {
        return { valid: false as const, error: "Quantity to add must be at least 1.", delta: 0, newStock: selectedRow.stockQuantity };
      }
      delta = raw;
    } else if (mode === "decrease") {
      if (raw <= 0) {
        return { valid: false as const, error: "Quantity to deduct must be at least 1.", delta: 0, newStock: selectedRow.stockQuantity };
      }
      delta = -raw;
    } else {
      if (raw < 0) {
        return { valid: false as const, error: "Exact stock quantity cannot be negative.", delta: 0, newStock: selectedRow.stockQuantity };
      }
      delta = raw - selectedRow.stockQuantity;
      if (delta === 0) {
        return { valid: false as const, error: "New quantity matches current stock (no change).", delta: 0, newStock: selectedRow.stockQuantity };
      }
    }

    const validation = validateInventoryAdjustment(
      selectedRow.stockQuantity,
      delta,
      reason.trim() || "placeholder"
    );

    if (!validation.valid) {
      return { valid: false as const, error: validation.error, delta, newStock: selectedRow.stockQuantity + delta };
    }

    return { valid: true as const, delta, newStock: validation.newStock };
  }, [selectedRow, mode, quantityInput, reason]);

  function handleRequestAdjustSubmit(e: React.FormEvent) {
    e.preventDefault();
    setModalError(null);

    if (!selectedRow || !computedAdjustment) return;
    if (!computedAdjustment.valid) {
      setModalError(computedAdjustment.error);
      return;
    }
    if (reason.trim().length < 3) {
      setModalError("Please provide a clear reason (at least 3 characters).");
      return;
    }

    // Require explicit ConfirmDialog warning for any downward stock adjustment!
    if (computedAdjustment.delta < 0) {
      setDownwardConfirmOpen(true);
      return;
    }

    void executeStockAdjustment(computedAdjustment.delta);
  }

  async function executeStockAdjustment(delta: number) {
    if (!selectedRow) return;
    setSubmitting(true);
    setModalError(null);

    try {
      const res = await fetch("/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variant_id: selectedRow.variantId,
          adjustment_quantity: delta,
          reason: reason.trim(),
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        adjustment?: {
          previous_quantity: number;
          adjustment_quantity: number;
          new_quantity: number;
        };
      };

      if (!res.ok) {
        throw new Error(data.error || "Inventory adjustment failed.");
      }

      toast({
        variant: "success",
        title: "Inventory updated",
        description: `${selectedRow.sku}: ${selectedRow.stockQuantity} → ${data.adjustment?.new_quantity ?? selectedRow.stockQuantity + delta}`,
      });

      setDownwardConfirmOpen(false);
      setSelectedRow(null);
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to adjust stock.";
      setModalError(msg);
      setDownwardConfirmOpen(false);
      toast({ variant: "error", title: "Adjustment failed", description: msg });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink-primary">
          Inventory Management
        </h2>
        <p className="mt-0.5 text-sm text-ink-secondary">
          Monitor live variant stock levels for active products and perform audited transactional
          stock adjustments.
        </p>
      </div>

      {/* Summary Strip (Active non-archived products, matching Dashboard counts) */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card padding="sm">
          <p className="text-xs font-medium text-ink-secondary">Active Variant SKUs</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-ink-primary">
            {formatNumber(summary.total)}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-medium text-ink-secondary">In Stock</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-[#15803D]">
            {formatNumber(summary.inStock)}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-medium text-ink-secondary">Low Stock</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-[#B45309]">
            {formatNumber(summary.lowStock)}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-medium text-ink-secondary">Out of Stock</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-[#DC2626]">
            {formatNumber(summary.outOfStock)}
          </p>
        </Card>
      </div>

      <Tabs defaultValue="stock">
        <TabsList>
          <TabsTrigger value="stock" badge={includeArchived ? stockRows.length : summary.total}>
            Stock Levels
          </TabsTrigger>
          <TabsTrigger value="history" badge={adjustments.length}>
            Adjustment History Log
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Stock Levels */}
        <TabsContent value="stock" className="space-y-4">
          <Card padding="sm">
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  placeholder="Search product, variant, or SKU..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  leftIcon={<Search className="h-4 w-4" />}
                />
                <Select
                  aria-label="Filter by stock status"
                  value={stockFilter}
                  onChange={(e) => setStockFilter(e.target.value as "all" | StockStatus)}
                  options={[
                    { value: "all", label: "All Stock Statuses" },
                    { value: "in_stock", label: "In Stock" },
                    { value: "low_stock", label: "Low Stock" },
                    { value: "out_of_stock", label: "Out of Stock" },
                  ]}
                />
                <Select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  options={[
                    { value: "all", label: "All Categories" },
                    ...initialData.categories.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
              </div>

              {archivedCount > 0 ? (
                <div className="flex items-center justify-between border-t border-border-subtle pt-2.5">
                  <Switch
                    size="sm"
                    checked={includeArchived}
                    onCheckedChange={setIncludeArchived}
                    label={`Include archived products (${formatNumber(archivedCount)} ${
                      archivedCount === 1 ? "variant" : "variants"
                    })`}
                  />
                </div>
              ) : null}
            </div>
          </Card>

          {filteredStock.length === 0 ? (
            <EmptyState
              icon={<Boxes className="h-5 w-5" />}
              title={stockRows.length === 0 ? "No inventory SKUs found" : "No matching SKUs"}
              description={
                stockRows.length === 0
                  ? "Create products with variants to track and adjust inventory here."
                  : "Adjust your search or stock filter criteria."
              }
            />
          ) : (
            <div className="space-y-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>Variant</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead align="right">Current Qty</TableHead>
                    <TableHead align="right">Threshold</TableHead>
                    <TableHead>Status</TableHead>
                    {canMutate ? <TableHead align="right">Action</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageItems.map((row) => {
                    const attrEntries = Object.entries(row.attributes);
                    return (
                      <TableRow key={row.variantId}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md border border-border-subtle bg-bg-secondary">
                              {row.productImage ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={row.productImage}
                                  alt={row.productName}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-ink-secondary">
                                  <Package className="h-4 w-4" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 max-w-[240px]">
                              <div className="flex items-center gap-1.5">
                                <Link
                                  href={`/products/${row.productId}/edit`}
                                  className="block truncate font-medium text-ink-primary hover:text-accent"
                                >
                                  {row.productName}
                                </Link>
                                {row.productStatus !== "published" ? (
                                  <ProductStatusBadge status={row.productStatus} size="sm" />
                                ) : null}
                              </div>
                              <p className="truncate text-xs text-ink-secondary">
                                {row.categoryName}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <p className="font-medium text-ink-primary">{row.variantTitle}</p>
                          {attrEntries.length > 0 ? (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {attrEntries.map(([k, v]) => (
                                <Badge key={k} variant="outline" size="sm">
                                  {k}: {v}
                                </Badge>
                              ))}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-ink-secondary">
                          {row.sku}
                        </TableCell>
                        <TableCell numeric className="text-base font-semibold">
                          {formatNumber(row.stockQuantity)}
                        </TableCell>
                        <TableCell numeric className="text-xs text-ink-secondary">
                          {formatNumber(row.lowStockThreshold)}
                        </TableCell>
                        <TableCell>
                          <StockStatusBadge status={row.stockStatus} size="sm" />
                        </TableCell>
                        {canMutate ? (
                          <TableCell align="right">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openAdjustModal(row)}
                              leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                            >
                              Adjust Stock
                            </Button>
                          </TableCell>
                        ) : null}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <Pagination
                page={safePage}
                totalPages={totalPages}
                totalItems={filteredStock.length}
                pageSize={PAGE_SIZE}
                itemLabel="variants"
                onPageChange={setPage}
              />
            </div>
          )}
        </TabsContent>

        {/* Tab 2: Adjustment History Log */}
        <TabsContent value="history">
          {adjustments.length === 0 ? (
            <EmptyState
              icon={<History className="h-5 w-5" />}
              title="No inventory adjustments logged yet"
              description="Every manual stock adjustment, order deduction, and cancellation restoration is permanently audited here."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Product / Variant</TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead align="right">Previous</TableHead>
                  <TableHead align="right">Delta</TableHead>
                  <TableHead align="right">New</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Adjusted By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {adjustments.map((adj) => {
                  const isPositive = adj.adjustment_quantity > 0;
                  return (
                    <TableRow key={adj.id}>
                      <TableCell className="whitespace-nowrap text-xs text-ink-secondary">
                        {formatDateTime(adj.created_at)}
                      </TableCell>
                      <TableCell>
                        <p className="font-medium text-ink-primary">{adj.productName}</p>
                        <p className="text-xs text-ink-secondary">{adj.variantTitle}</p>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-ink-secondary">
                        {adj.variantSku}
                      </TableCell>
                      <TableCell numeric className="text-ink-secondary">
                        {formatNumber(adj.previous_quantity)}
                      </TableCell>
                      <TableCell numeric>
                        <Badge variant={isPositive ? "success" : "error"} size="sm" className="tabular-nums">
                          {isPositive ? `+${adj.adjustment_quantity}` : adj.adjustment_quantity}
                        </Badge>
                      </TableCell>
                      <TableCell numeric className="font-semibold">
                        {formatNumber(adj.new_quantity)}
                      </TableCell>
                      <TableCell className="max-w-[240px] text-xs text-ink-primary">
                        {adj.reason}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-ink-secondary">
                        {adj.adjustedByName}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </TabsContent>
      </Tabs>

      {/* Audited Stock Adjustment Modal */}
      <Dialog
        open={Boolean(selectedRow)}
        onClose={() => !submitting && setSelectedRow(null)}
        size="md"
        title="Adjust Stock Quantity"
        description={
          selectedRow
            ? `${selectedRow.productName} · ${selectedRow.variantTitle} (${selectedRow.sku})`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" disabled={submitting} onClick={() => setSelectedRow(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="stock-adjust-form"
              variant={computedAdjustment && computedAdjustment.delta < 0 ? "danger" : "primary"}
              loading={submitting}
              disabled={!computedAdjustment || !computedAdjustment.valid}
            >
              Apply Adjustment
            </Button>
          </>
        }
      >
        {selectedRow ? (
          <form id="stock-adjust-form" onSubmit={handleRequestAdjustSubmit} className="space-y-4">
            {modalError ? <Alert variant="error" description={modalError} /> : null}

            {/* Mode Selector (wraps cleanly on narrow mobile viewports) */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode("increase");
                  setQuantityInput("1");
                }}
                className={`flex min-w-[112px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-2.5 text-xs font-semibold transition-colors ${
                  mode === "increase"
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-border-subtle bg-bg-primary text-ink-secondary hover:bg-bg-secondary"
                }`}
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                Increase (+)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("decrease");
                  setQuantityInput("1");
                }}
                className={`flex min-w-[112px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-2.5 text-xs font-semibold transition-colors ${
                  mode === "decrease"
                    ? "border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C]"
                    : "border-border-subtle bg-bg-primary text-ink-secondary hover:bg-bg-secondary"
                }`}
              >
                <Minus className="h-3.5 w-3.5 shrink-0" />
                Decrease (-)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("set");
                  setQuantityInput(String(selectedRow.stockQuantity));
                }}
                className={`flex min-w-[112px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-2.5 text-xs font-semibold transition-colors ${
                  mode === "set"
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-border-subtle bg-bg-primary text-ink-secondary hover:bg-bg-secondary"
                }`}
              >
                Set Exact
              </button>
            </div>

            <FormField
              label={
                mode === "increase"
                  ? "Quantity to Add"
                  : mode === "decrease"
                    ? "Quantity to Deduct"
                    : "Target Exact Quantity"
              }
              required
            >
              <Input
                type="number"
                min={mode === "set" ? "0" : "1"}
                step="1"
                value={quantityInput}
                onChange={(e) => setQuantityInput(e.target.value)}
              />
            </FormField>

            {/* Live Stock Calculation Preview */}
            <div className="rounded-lg border border-border-subtle bg-bg-secondary px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-secondary">
                Live Stock Preview
              </p>
              <div className="mt-2 flex items-center justify-between gap-2 text-sm tabular-nums">
                <div>
                  <span className="block text-[11px] text-ink-secondary">Previous</span>
                  <span className="text-base font-semibold text-ink-primary">
                    {selectedRow.stockQuantity}
                  </span>
                </div>
                <ArrowRight className="h-4 w-4 text-ink-secondary" />
                <div>
                  <span className="block text-[11px] text-ink-secondary">Adjustment</span>
                  <span
                    className={`text-base font-semibold ${
                      computedAdjustment && computedAdjustment.delta > 0
                        ? "text-[#15803D]"
                        : computedAdjustment && computedAdjustment.delta < 0
                          ? "text-[#DC2626]"
                          : "text-ink-secondary"
                    }`}
                  >
                    {computedAdjustment
                      ? computedAdjustment.delta > 0
                        ? `+${computedAdjustment.delta}`
                        : String(computedAdjustment.delta)
                      : "0"}
                  </span>
                </div>
                <ArrowRight className="h-4 w-4 text-ink-secondary" />
                <div>
                  <span className="block text-[11px] text-ink-secondary">New Stock</span>
                  <span className="text-base font-semibold text-ink-primary">
                    {computedAdjustment ? Math.max(0, computedAdjustment.newStock) : selectedRow.stockQuantity}
                  </span>
                </div>
              </div>
              {computedAdjustment && !computedAdjustment.valid ? (
                <p className="mt-2 text-xs text-[#DC2626]">{computedAdjustment.error}</p>
              ) : null}
            </div>

            <FormField label="Adjustment Reason (Mandatory Audit Note)" required>
              <Textarea
                rows={2}
                placeholder="e.g. New stock received from warehouse PO-104"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </FormField>

            <div className="flex flex-wrap gap-1.5">
              {REASON_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className="rounded-full border border-border-subtle bg-bg-secondary px-2.5 py-1 text-[11.5px] font-medium text-ink-secondary transition-colors hover:border-accent hover:text-accent"
                >
                  {preset}
                </button>
              ))}
            </div>
          </form>
        ) : null}
      </Dialog>

      {/* Extra ConfirmDialog for Downward Stock Adjustments */}
      <ConfirmDialog
        open={downwardConfirmOpen}
        onClose={() => setDownwardConfirmOpen(false)}
        onConfirm={() => {
          if (computedAdjustment && computedAdjustment.valid) {
            void executeStockAdjustment(computedAdjustment.delta);
          }
        }}
        tone="danger"
        loading={submitting}
        title="Confirm downward stock adjustment"
        description={
          selectedRow && computedAdjustment
            ? `You are reducing stock for "${selectedRow.productName}" (${selectedRow.sku}) by ${Math.abs(computedAdjustment.delta)} unit(s), from ${selectedRow.stockQuantity} down to ${computedAdjustment.newStock}. This immediately impacts storefront availability.`
            : undefined
        }
        confirmLabel="Confirm Stock Reduction"
      />
    </div>
  );
}
