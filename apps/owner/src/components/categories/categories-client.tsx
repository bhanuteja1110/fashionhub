"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  FolderTree,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { slugify } from "@spread/shared";
import {
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  FormField,
  Input,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  useToast,
} from "@spread/ui";
import { ImageUpload } from "@/components/common/image-upload";
import type { CategoryWithCount } from "@/lib/owner-data";

interface CategoryFormState {
  name: string;
  slug: string;
  description: string;
  image_url: string | null;
  banner_url: string | null;
  is_active: boolean;
  display_order: string;
}

const EMPTY_FORM: CategoryFormState = {
  name: "",
  slug: "",
  description: "",
  image_url: null,
  banner_url: null,
  is_active: true,
  display_order: "0",
};

/**
 * Gentle live slug sanitizer for `onChange` that preserves trailing hyphens
 * while typing; full `slugify()` runs on `onBlur` and submit.
 */
function sanitizeSlugDraft(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-\s]+/g, "")
    .replace(/\s+/g, "-")
    .replace(/-{2,}/g, "-");
}

export function CategoriesClient({
  initialCategories,
  canMutate,
}: {
  initialCategories: CategoryWithCount[];
  canMutate: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [categories, setCategories] = React.useState<CategoryWithCount[]>(initialCategories);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CategoryWithCount | null>(null);
  const [form, setForm] = React.useState<CategoryFormState>(EMPTY_FORM);
  const [slugTouched, setSlugTouched] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<CategoryWithCount | null>(null);

  React.useEffect(() => {
    setCategories(initialCategories);
  }, [initialCategories]);

  function openCreate() {
    setEditing(null);
    setSlugTouched(false);
    const maxOrder = categories.reduce((m, c) => Math.max(m, c.display_order), -1);
    setForm({
      ...EMPTY_FORM,
      display_order: String(maxOrder + 1),
    });
    setModalOpen(true);
  }

  function openEdit(category: CategoryWithCount) {
    setEditing(category);
    setSlugTouched(true);
    setForm({
      name: category.name,
      slug: category.slug,
      description: category.description ?? "",
      image_url: category.image_url,
      banner_url: category.banner_url,
      is_active: category.is_active,
      display_order: String(category.display_order),
    });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const cleanSlug = slugify(form.slug);
    if (cleanSlug !== form.slug) {
      setForm((prev) => ({ ...prev, slug: cleanSlug }));
    }

    if (!form.name.trim() || !cleanSlug) {
      toast({
        variant: "error",
        title: "Name and slug are required",
      });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        slug: cleanSlug,
        description: form.description.trim() || null,
        image_url: form.image_url,
        banner_url: form.banner_url,
        is_active: form.is_active,
        display_order: Math.max(0, parseInt(form.display_order, 10) || 0),
      };

      const endpoint = editing ? `/api/categories/${editing.id}` : "/api/categories";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        category?: CategoryWithCount;
      };
      if (!res.ok) {
        throw new Error(data.error || "Failed to save category.");
      }

      if (data.category) {
        const savedCat = data.category;
        setCategories((prev) => {
          const exists = prev.some((c) => c.id === savedCat.id);
          const next = exists
            ? prev.map((c) =>
                c.id === savedCat.id ? { ...c, ...savedCat } : c
              )
            : [...prev, { ...savedCat, product_count: 0 }];
          return next.sort((a, b) => a.display_order - b.display_order);
        });
      } else {
        router.refresh();
      }

      toast({
        variant: "success",
        title: editing ? "Category updated" : "Category created",
        description: `"${payload.name}" is now synced with the storefront.`,
      });
      setModalOpen(false);
    } catch (err) {
      toast({
        variant: "error",
        title: "Save failed",
        description:
          err instanceof Error
            ? err.message
            : "Network error — please check your connection.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(category: CategoryWithCount, nextActive: boolean) {
    if (busyId) return;
    setBusyId(category.id);
    const prevActive = category.is_active;
    setCategories((prev) =>
      prev.map((c) => (c.id === category.id ? { ...c, is_active: nextActive } : c))
    );
    try {
      const res = await fetch(`/api/categories/${category.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: nextActive }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Update failed.");

      toast({
        variant: "success",
        title: nextActive ? "Category activated" : "Category hidden",
      });
    } catch (err) {
      setCategories((prev) =>
        prev.map((c) => (c.id === category.id ? { ...c, is_active: prevActive } : c))
      );
      toast({
        variant: "error",
        title: "Status update failed",
        description:
          err instanceof Error
            ? err.message
            : "Network error — could not update category.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleMoveOrder(index: number, direction: -1 | 1) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= categories.length) return;

    const current = categories[index]!;
    const neighbor = categories[targetIdx]!;

    const swapped = [...categories];
    swapped[index] = neighbor;
    swapped[targetIdx] = current;

    let nextCategories: CategoryWithCount[];
    let updates: { id: string; display_order: number }[];

    if (current.display_order !== neighbor.display_order) {
      const currentNewOrder = neighbor.display_order;
      const neighborNewOrder = current.display_order;
      swapped[index] = { ...neighbor, display_order: neighborNewOrder };
      swapped[targetIdx] = { ...current, display_order: currentNewOrder };
      nextCategories = swapped;
      updates = [
        { id: current.id, display_order: currentNewOrder },
        { id: neighbor.id, display_order: neighborNewOrder },
      ];
    } else {
      // When adjacent categories share the same display_order (e.g. both 0),
      // normalize sequential display_order indices so reordering always persists deterministically.
      nextCategories = swapped.map((cat, idx) => ({
        ...cat,
        display_order: idx,
      }));
      updates = nextCategories
        .filter((cat, idx) => {
          const original = swapped[idx]!;
          return original.display_order !== cat.display_order;
        })
        .map((cat) => ({ id: cat.id, display_order: cat.display_order }));
    }

    setBusyId(current.id);
    try {
      const responses = await Promise.all(
        updates.map((u) =>
          fetch(`/api/categories/${u.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ display_order: u.display_order }),
          })
        )
      );

      if (responses.some((res) => !res.ok)) {
        throw new Error("Could not reorder categories.");
      }

      setCategories(nextCategories);
      router.refresh();
    } catch (err) {
      toast({
        variant: "error",
        title: "Reorder failed",
        description: err instanceof Error ? err.message : "Failed to update display order.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await fetch(`/api/categories/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete category.");
      }

      setCategories((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      toast({
        variant: "success",
        title: "Category deleted",
        description: `"${deleteTarget.name}" has been removed.`,
      });
      setDeleteTarget(null);
      router.refresh();
    } catch (err) {
      toast({
        variant: "error",
        title: "Cannot delete category",
        description: err instanceof Error ? err.message : "Delete failed.",
      });
      setDeleteTarget(null);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink-primary">
            Categories
          </h2>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Organize your catalog collections, display ordering, and storefront category banners.
          </p>
        </div>

        {canMutate ? (
          <Button onClick={openCreate} leftIcon={<Plus className="h-4 w-4" />}>
            New Category
          </Button>
        ) : null}
      </div>

      {categories.length === 0 ? (
        <EmptyState
          icon={<FolderTree className="h-5 w-5" />}
          title="No categories created yet"
          description="Create your first product category so you can organize products on the storefront."
          action={
            canMutate ? (
              <Button onClick={openCreate} leftIcon={<Plus className="h-4 w-4" />}>
                Create First Category
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Slug</TableHead>
              <TableHead align="center">Products</TableHead>
              <TableHead>Active</TableHead>
              {canMutate ? <TableHead align="right">Actions</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {categories.map((cat, idx) => (
              <TableRow key={cat.id}>
                <TableCell className="w-[110px]">
                  <div className="flex items-center gap-1">
                    <span className="w-6 text-xs font-medium tabular-nums text-ink-secondary">
                      {cat.display_order}
                    </span>
                    {canMutate ? (
                      <>
                        <button
                          type="button"
                          disabled={idx === 0 || busyId !== null}
                          onClick={() => void handleMoveOrder(idx, -1)}
                          aria-label={`Move ${cat.name} up`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-ink-secondary hover:bg-bg-secondary hover:text-ink-primary disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === categories.length - 1 || busyId !== null}
                          onClick={() => void handleMoveOrder(idx, 1)}
                          aria-label={`Move ${cat.name} down`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-ink-secondary hover:bg-bg-secondary hover:text-ink-primary disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md border border-border-subtle bg-bg-secondary">
                      {cat.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={cat.image_url}
                          alt={cat.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-ink-secondary">
                          <FolderTree className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 max-w-[260px]">
                      <p className="truncate font-medium text-ink-primary">{cat.name}</p>
                      {cat.description ? (
                        <p className="truncate text-xs text-ink-secondary">{cat.description}</p>
                      ) : null}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="font-mono text-xs text-ink-secondary">/{cat.slug}</TableCell>
                <TableCell align="center">
                  <Badge variant="secondary" size="sm" className="tabular-nums">
                    {cat.product_count} {cat.product_count === 1 ? "product" : "products"}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Switch
                    size="sm"
                    checked={cat.is_active}
                    disabled={!canMutate || busyId === cat.id}
                    onCheckedChange={(checked) => void handleToggleActive(cat, checked)}
                    aria-label={`Toggle active state for ${cat.name}`}
                  />
                </TableCell>
                {canMutate ? (
                  <TableCell align="right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => openEdit(cat)}
                        aria-label={`Edit ${cat.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-[#DC2626] hover:bg-[#FEF2F2]"
                        onClick={() => setDeleteTarget(cat)}
                        aria-label={`Delete ${cat.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {/* Create / Edit Category Modal */}
      <Dialog
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        size="lg"
        title={editing ? `Edit Category — ${editing.name}` : "Create Category"}
        description="Configure collection metadata, storefront card image, and optional hero banner."
        footer={
          <>
            <Button variant="outline" disabled={saving} onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="category-form" loading={saving}>
              {editing ? "Save Changes" : "Create Category"}
            </Button>
          </>
        }
      >
        <form id="category-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Category Name" required>
              <Input
                placeholder="e.g. Outerwear"
                value={form.name}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm((prev) => ({
                    ...prev,
                    name: val,
                    slug: slugTouched ? prev.slug : slugify(val),
                  }));
                }}
              />
            </FormField>

            <FormField label="URL Slug" required>
              <Input
                placeholder="outerwear"
                value={form.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setForm((prev) => ({ ...prev, slug: sanitizeSlugDraft(e.target.value) }));
                }}
                onBlur={() =>
                  setForm((prev) => ({ ...prev, slug: slugify(prev.slug) }))
                }
              />
            </FormField>
          </div>

          <FormField label="Description">
            <Textarea
              rows={3}
              placeholder="Short collection summary displayed on the category landing page."
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Display Order" hint="Lower numbers appear first.">
              <Input
                type="number"
                min="0"
                step="1"
                value={form.display_order}
                onChange={(e) => setForm((prev) => ({ ...prev, display_order: e.target.value }))}
              />
            </FormField>

            <div className="flex items-end pb-1.5">
              <Switch
                checked={form.is_active}
                onCheckedChange={(checked) => setForm((prev) => ({ ...prev, is_active: checked }))}
                label="Active on Storefront"
                description="Inactive categories are hidden from shoppers."
              />
            </div>
          </div>

          <div className="grid gap-4 pt-2 sm:grid-cols-2">
            <ImageUpload
              bucket="category-images"
              label="Category Thumbnail Image"
              aspectClassName="aspect-[4/3]"
              value={form.image_url}
              onChange={(url) => setForm((prev) => ({ ...prev, image_url: url }))}
            />
            <ImageUpload
              bucket="category-images"
              label="Category Banner Image (Optional)"
              aspectClassName="aspect-[16/9]"
              value={form.banner_url}
              onChange={(url) => setForm((prev) => ({ ...prev, banner_url: url }))}
            />
          </div>
        </form>
      </Dialog>

      {/* Delete ConfirmDialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        tone="danger"
        loading={Boolean(deleteTarget && busyId === deleteTarget.id)}
        title="Delete category?"
        description={
          deleteTarget
            ? deleteTarget.product_count > 0
              ? `"${deleteTarget.name}" still contains ${deleteTarget.product_count} product(s). The server will block deletion until those products are reassigned or removed.`
              : `Permanently delete category "${deleteTarget.name}"? This action cannot be undone.`
            : undefined
        }
        confirmLabel="Delete Category"
      />
    </div>
  );
}
