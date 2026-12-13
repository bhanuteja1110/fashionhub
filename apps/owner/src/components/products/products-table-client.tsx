"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import {
  formatCurrency,
  type Category,
  type ProductStatus,
  type StockStatus,
} from "@spread/shared";
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  Pagination,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useToast,
} from "@spread/ui";
import { ProductStatusBadge, StockStatusBadge } from "@/components/common/status-badge";
import { formatDate, formatNumber } from "@/lib/format";
import type { OwnerProductRow, ProductsPageData } from "@/lib/owner-data";

const PAGE_SIZE = 15;

export interface ProductsTableClientProps {
  initialData: ProductsPageData;
  storeUrl: string;
  canMutate: boolean;
}

export function ProductsTableClient({
  initialData,
  storeUrl,
  canMutate,
}: ProductsTableClientProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [products, setProducts] = React.useState<OwnerProductRow[]>(initialData.products);
  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<string>("all");
  const [statusFilter, setStatusFilter] = React.useState<"all" | ProductStatus>("all");
  const [stockFilter, setStockFilter] = React.useState<"all" | StockStatus>("all");
  const [sortBy, setSortBy] = React.useState<string>("newest");
  const [page, setPage] = React.useState(1);

  const [busyActions, setBusyActions] = React.useState<Record<string, string>>({});
  const busyRef = React.useRef<Set<string>>(new Set());
  const [archiveTarget, setArchiveTarget] = React.useState<OwnerProductRow | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<OwnerProductRow | null>(null);

  const startRowAction = React.useCallback((productId: string, action: string): boolean => {
    if (busyRef.current.has(productId)) return false;
    busyRef.current.add(productId);
    setBusyActions((prev) => ({ ...prev, [productId]: action }));
    return true;
  }, []);

  const endRowAction = React.useCallback((productId: string) => {
    busyRef.current.delete(productId);
    setBusyActions((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  }, []);

  React.useEffect(() => {
    setProducts(initialData.products);
  }, [initialData.products]);

  const summary = React.useMemo(() => {
    let published = 0;
    let draft = 0;
    let lowStock = 0;
    for (const p of products) {
      if (p.product_status === "published") published += 1;
      else if (p.product_status === "draft") draft += 1;
      if (
        p.product_status !== "archived" &&
        (p.stock_status === "low_stock" || p.stock_status === "out_of_stock")
      ) {
        lowStock += 1;
      }
    }
    return { total: products.length, published, draft, lowStock };
  }, [products]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (q) {
        const matches =
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.brand ?? "").toLowerCase().includes(q) ||
          p.category_name.toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (categoryFilter !== "all" && p.category_id !== categoryFilter) return false;
      if (statusFilter !== "all" && p.product_status !== statusFilter) return false;
      if (stockFilter !== "all" && p.stock_status !== stockFilter) return false;
      return true;
    });

    list.sort((a, b) => {
      switch (sortBy) {
        case "oldest":
          return a.created_at.localeCompare(b.created_at);
        case "price_asc":
          return a.selling_price - b.selling_price;
        case "price_desc":
          return b.selling_price - a.selling_price;
        case "name_asc":
          return a.name.localeCompare(b.name);
        case "stock_asc":
          return a.total_stock - b.total_stock;
        case "newest":
        default:
          return b.created_at.localeCompare(a.created_at);
      }
    });

    return list;
  }, [products, search, categoryFilter, statusFilter, stockFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  React.useEffect(() => {
    setPage(1);
  }, [search, categoryFilter, statusFilter, stockFilter, sortBy]);

  async function handleDuplicate(product: OwnerProductRow) {
    if (!startRowAction(product.id, "duplicate")) return;
    try {
      const res = await fetch(`/api/products/${product.id}/duplicate`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        product?: OwnerProductRow;
      };
      if (!res.ok) {
        throw new Error(data.error || "Failed to duplicate product.");
      }
      if (data.product) {
        const duplicatedRow: OwnerProductRow = {
          ...product,
          ...data.product,
          product_status: "draft",
          is_featured: false,
          is_bestseller: false,
        };
        setProducts((prev) => [duplicatedRow, ...prev]);
      } else {
        router.refresh();
      }
      toast({
        variant: "success",
        title: "Product duplicated as draft",
        description: `Created "${data.product?.name ?? "Copy"}" with unique slug and SKUs.`,
      });
    } catch (err) {
      toast({
        variant: "error",
        title: "Duplicate failed",
        description:
          err instanceof Error
            ? err.message
            : "Network error — please check your connection and try again.",
      });
    } finally {
      endRowAction(product.id);
    }
  }

  async function handleQuickPublish(product: OwnerProductRow) {
    if (!startRowAction(product.id, "publish")) return;
    const wasArchived = product.product_status === "archived";
    try {
      const res = await fetch(`/api/products/${product.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_status: "published" }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to publish product.");
      }
      setProducts((prev) =>
        prev.map((p) =>
          p.id === product.id ? { ...p, product_status: "published" } : p
        )
      );
      toast({
        variant: "success",
        title: wasArchived ? "Product restored & published" : "Product published",
        description: `"${product.name}" is now live on the storefront.`,
      });
    } catch (err) {
      toast({
        variant: "error",
        title: "Publish failed",
        description:
          err instanceof Error
            ? err.message
            : "Network error — please check your connection and try again.",
      });
    } finally {
      endRowAction(product.id);
    }
  }

  async function handleConfirmArchive() {
    if (!archiveTarget) return;
    const target = archiveTarget;
    if (!startRowAction(target.id, "archive")) return;
    try {
      const res = await fetch(`/api/products/${target.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_status: "archived" }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to archive product.");
      }
      setProducts((prev) =>
        prev.map((p) =>
          p.id === target.id ? { ...p, product_status: "archived" } : p
        )
      );
      toast({
        variant: "success",
        title: "Product archived",
        description: `"${target.name}" has been hidden from the storefront.`,
      });
      setArchiveTarget(null);
    } catch (err) {
      toast({
        variant: "error",
        title: "Archive failed",
        description:
          err instanceof Error
            ? err.message
            : "Network error — please check your connection and try again.",
      });
    } finally {
      endRowAction(target.id);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    if (!startRowAction(target.id, "delete")) return;
    try {
      const res = await fetch(`/api/products/${target.id}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete product.");
      }
      setProducts((prev) => prev.filter((p) => p.id !== target.id));
      toast({
        variant: "success",
        title: "Product deleted",
        description: `"${target.name}" has been permanently removed from your store.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      toast({
        variant: "error",
        title: "Delete failed",
        description:
          err instanceof Error
            ? err.message
            : "Network error — please check your connection and try again.",
      });
    } finally {
      endRowAction(target.id);
    }
  }

  const categoryOptions = [
    { value: "all", label: "All Categories" },
    ...initialData.categories.map((cat: Category) => ({
      value: cat.id,
      label: cat.name,
    })),
  ];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink-primary">
            Product Catalog
          </h2>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Create, organize, and publish products with variants and live inventory.
          </p>
        </div>
        {canMutate ? (
          <Link
            href="/products/new"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#111318] px-4 text-sm font-medium text-white shadow-subtle transition-colors hover:bg-[#232730]"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </Link>
        ) : null}
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card padding="sm">
          <p className="text-xs font-medium text-ink-secondary">Total Products</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-ink-primary">
            {formatNumber(summary.total)}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-medium text-ink-secondary">Published</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-[#15803D]">
            {formatNumber(summary.published)}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-medium text-ink-secondary">Drafts</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-[#B45309]">
            {formatNumber(summary.draft)}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-medium text-ink-secondary">Low / Out of Stock</p>
          <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-[#DC2626]">
            {formatNumber(summary.lowStock)}
          </p>
        </Card>
      </div>

      {/* Filter Bar */}
      <Card padding="sm">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          <Input
            placeholder="Search name, SKU, or brand..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
          <Select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            options={categoryOptions}
          />
          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | ProductStatus)}
            options={[
              { value: "all", label: "All Statuses" },
              { value: "published", label: "Published" },
              { value: "draft", label: "Draft" },
              { value: "archived", label: "Archived" },
            ]}
          />
          <Select
            aria-label="Filter by stock status"
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value as "all" | StockStatus)}
            options={[
              { value: "all", label: "All Stock Levels" },
              { value: "in_stock", label: "In Stock" },
              { value: "low_stock", label: "Low Stock" },
              { value: "out_of_stock", label: "Out of Stock" },
            ]}
          />
          <Select
            aria-label="Sort products"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            options={[
              { value: "newest", label: "Sort: Newest" },
              { value: "oldest", label: "Sort: Oldest" },
              { value: "name_asc", label: "Sort: Name (A–Z)" },
              { value: "price_asc", label: "Sort: Price (Low–High)" },
              { value: "price_desc", label: "Sort: Price (High–Low)" },
              { value: "stock_asc", label: "Sort: Lowest Stock" },
            ]}
          />
        </div>
      </Card>

      {/* Products Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Package className="h-5 w-5" />}
          title={products.length === 0 ? "No products in your store yet" : "No matching products"}
          description={
            products.length === 0
              ? "Add your first product with images, pricing, and variants to publish to the Famous Fashion Hub storefront."
              : "Try adjusting your search query or clearing one of the active filters."
          }
          action={
            products.length === 0 && canMutate ? (
              <Link
                href="/products/new"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#111318] px-4 text-sm font-medium text-white shadow-subtle transition-colors hover:bg-[#232730]"
              >
                <Plus className="h-4 w-4" />
                Create First Product
              </Link>
            ) : (
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setCategoryFilter("all");
                  setStatusFilter("all");
                  setStockFilter("all");
                }}
              >
                Reset Filters
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>SKU</TableHead>
                <TableHead>Category</TableHead>
                <TableHead align="right">Price</TableHead>
                <TableHead align="right">Stock</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                <TableHead align="right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageItems.map((product) => (
                <TableRow key={product.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-md border border-border-subtle bg-bg-secondary">
                        {product.main_image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={product.main_image_url}
                            alt={product.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-ink-secondary">
                            <Package className="h-4 w-4" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 max-w-[240px]">
                        <Link
                          href={`/products/${product.id}/edit`}
                          className="block truncate font-medium text-ink-primary hover:text-accent"
                        >
                          {product.name}
                        </Link>
                        <p className="truncate text-xs text-ink-secondary">
                          {product.variant_count}{" "}
                          {product.variant_count === 1 ? "variant" : "variants"}
                          {product.brand ? ` · ${product.brand}` : ""}
                        </p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-ink-secondary">
                    {product.sku}
                  </TableCell>
                  <TableCell className="text-sm text-ink-secondary">
                    {product.category_name}
                  </TableCell>
                  <TableCell numeric>
                    <p className="font-medium text-ink-primary">
                      {formatCurrency(product.selling_price, initialData.currency)}
                    </p>
                    {product.original_price && product.original_price > product.selling_price ? (
                      <p className="text-xs text-ink-secondary line-through">
                        {formatCurrency(product.original_price, initialData.currency)}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell numeric>
                    <div className="flex flex-col items-end gap-1">
                      <span className="font-medium text-ink-primary">
                        {formatNumber(product.total_stock)}
                      </span>
                      <StockStatusBadge status={product.stock_status} size="sm" />
                    </div>
                  </TableCell>
                  <TableCell>
                    <ProductStatusBadge status={product.product_status} size="sm" />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-ink-secondary">
                    {formatDate(product.created_at)}
                  </TableCell>
                  <TableCell align="right">
                    <div className="inline-flex items-center justify-end gap-1">
                      {product.product_status === "published" ? (
                        <a
                          href={`${storeUrl}/product/${product.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="View on storefront"
                          aria-label={`View ${product.name} on storefront`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-ink-secondary transition-colors hover:bg-bg-secondary hover:text-ink-primary"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : null}

                      <Link
                        href={`/products/${product.id}/edit`}
                        title="Edit product"
                        aria-label={`Edit ${product.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-ink-secondary transition-colors hover:bg-bg-secondary hover:text-ink-primary"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Link>

                      {canMutate ? (
                        <>
                          <button
                            type="button"
                            disabled={Boolean(busyActions[product.id])}
                            onClick={() => void handleDuplicate(product)}
                            title="Duplicate as draft"
                            aria-label={`Duplicate ${product.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-ink-secondary transition-colors hover:bg-bg-secondary hover:text-ink-primary disabled:opacity-40"
                          >
                            {busyActions[product.id] === "duplicate" ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>

                          {product.product_status !== "published" ? (
                            <button
                              type="button"
                              disabled={Boolean(busyActions[product.id])}
                              onClick={() => void handleQuickPublish(product)}
                              title={
                                product.product_status === "archived"
                                  ? "Unarchive & publish product"
                                  : "Publish product"
                              }
                              aria-label={
                                product.product_status === "archived"
                                  ? `Unarchive and publish ${product.name}`
                                  : `Publish ${product.name}`
                              }
                              className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-ink-secondary transition-colors hover:bg-[#F0FDF4] hover:text-[#15803D] disabled:opacity-40"
                            >
                              {busyActions[product.id] === "publish" ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#15803D]" />
                              ) : product.product_status === "archived" ? (
                                <RotateCcw className="h-3.5 w-3.5" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              )}
                            </button>
                          ) : null}

                          {product.product_status !== "archived" ? (
                            <button
                              type="button"
                              disabled={Boolean(busyActions[product.id])}
                              onClick={() => setArchiveTarget(product)}
                              title="Archive product"
                              aria-label={`Archive ${product.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-ink-secondary transition-colors hover:bg-[#FFFBEB] hover:text-[#B45309] disabled:opacity-40"
                            >
                              {busyActions[product.id] === "archive" ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B45309]" />
                              ) : (
                                <Archive className="h-3.5 w-3.5" />
                              )}
                            </button>
                          ) : null}

                          <button
                            type="button"
                            disabled={Boolean(busyActions[product.id])}
                            onClick={() => setDeleteTarget(product)}
                            title="Delete product"
                            aria-label={`Delete ${product.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-ink-secondary transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626] disabled:opacity-40"
                          >
                            {busyActions[product.id] === "delete" ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#DC2626]" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <Pagination
            page={safePage}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={PAGE_SIZE}
            itemLabel="products"
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Archive ConfirmDialog */}
      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => {
          if (archiveTarget && busyActions[archiveTarget.id]) return;
          setArchiveTarget(null);
        }}
        onConfirm={handleConfirmArchive}
        tone="danger"
        loading={Boolean(archiveTarget && busyActions[archiveTarget.id] === "archive")}
        title="Archive this product?"
        description={
          archiveTarget
            ? `"${archiveTarget.name}" will immediately be hidden from the storefront and customers will not be able to purchase it. You can republish it later.`
            : undefined
        }
        confirmLabel="Archive Product"
      />

      {/* Delete ConfirmDialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (deleteTarget && busyActions[deleteTarget.id]) return;
          setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDelete}
        tone="danger"
        loading={Boolean(deleteTarget && busyActions[deleteTarget.id] === "delete")}
        title="Delete product permanently?"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.name}" along with all its variants and images? Past order snapshots will remain intact, but this action cannot be undone.`
            : undefined
        }
        confirmLabel="Delete Permanently"
      />
    </div>
  );
}
