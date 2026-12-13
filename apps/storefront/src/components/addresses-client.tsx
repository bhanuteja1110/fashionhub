"use client";

import * as React from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Check, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { addressSchema, type Address, type AddressInput } from "@spread/shared";
import {
  Badge,
  Button,
  Checkbox,
  ConfirmDialog,
  Dialog,
  EmptyState,
  FormField,
  Input,
  useToast,
} from "@spread/ui";

const EMPTY_VALUES: AddressInput = {
  full_name: "",
  phone: "",
  address_line_1: "",
  address_line_2: "",
  locality: "",
  city: "",
  state: "",
  postal_code: "",
  country: "India",
  is_default: false,
};

export function AddressesClient({
  initialAddresses,
}: {
  initialAddresses: Address[];
}) {
  const { toast } = useToast();
  const [addresses, setAddresses] = React.useState<Address[]>(initialAddresses);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Address | null>(null);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const form = useForm<AddressInput>({
    resolver: zodResolver(addressSchema),
    defaultValues: EMPTY_VALUES,
  });

  const openAddDialog = () => {
    setEditing(null);
    form.reset({
      ...EMPTY_VALUES,
      is_default: addresses.length === 0,
    });
    setDialogOpen(true);
  };

  const openEditDialog = (addr: Address) => {
    setEditing(addr);
    form.reset({
      full_name: addr.full_name,
      phone: addr.phone,
      address_line_1: addr.address_line_1,
      address_line_2: addr.address_line_2 ?? "",
      locality: addr.locality ?? "",
      city: addr.city,
      state: addr.state,
      postal_code: addr.postal_code,
      country: addr.country,
      is_default: addr.is_default,
    });
    setDialogOpen(true);
  };

  const onSubmit = async (values: AddressInput) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const url = editing ? `/api/addresses/${editing.id}` : "/api/addresses";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = (await res.json().catch(() => ({}))) as {
        addresses?: Address[];
        error?: string;
      };

      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not save address",
          description: data.error ?? "Please verify all fields.",
        });
        return;
      }

      if (data.addresses) {
        setAddresses(data.addresses);
      }
      setDialogOpen(false);
      toast({
        variant: "success",
        title: editing ? "Address updated" : "Address added",
      });
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to save address. Please check your internet connection.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetDefault = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/addresses/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_default: true }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        addresses?: Address[];
        error?: string;
      };
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not set default",
          description: data.error,
        });
        return;
      }
      if (data.addresses) setAddresses(data.addresses);
      toast({ variant: "success", title: "Default delivery address updated" });
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to update default address right now.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingId || busyId) return;
    setBusyId(deletingId);
    try {
      const res = await fetch(`/api/addresses/${deletingId}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as {
        addresses?: Address[];
        error?: string;
      };
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not delete address",
          description: data.error,
        });
        return;
      }
      if (data.addresses) setAddresses(data.addresses);
      toast({ variant: "success", title: "Address deleted" });
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to delete address right now.",
      });
    } finally {
      setBusyId(null);
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-border-subtle pb-5 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display spread-balance text-2xl font-semibold tracking-[-0.03em] text-ink-primary sm:text-[26px]">
            Saved Addresses
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Manage delivery addresses for faster checkout.
          </p>
        </div>
        <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openAddDialog}>
          Add Address
        </Button>
      </div>

      {addresses.length === 0 ? (
        <EmptyState
          icon={<MapPin className="h-6 w-6" />}
          title="No saved addresses"
          description="Add a shipping address to speed up your Famous Fashion Hub checkout experience."
          action={
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openAddDialog}>
              Add Your First Address
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {addresses.map((addr) => (
            <div
              key={addr.id}
              className="flex flex-col justify-between rounded-lg border border-border-subtle bg-bg-primary p-5 shadow-subtle"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-sm font-semibold text-ink-primary">
                    {addr.full_name}
                  </h2>
                  {addr.is_default ? (
                    <Badge variant="accent" size="sm">
                      Default
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-ink-secondary">{addr.phone}</p>
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                  {addr.address_line_1}
                  {addr.address_line_2 ? `, ${addr.address_line_2}` : ""}
                  {addr.locality ? `, ${addr.locality}` : ""}
                  <br />
                  {addr.city}, {addr.state} — {addr.postal_code}
                  <br />
                  {addr.country}
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border-subtle pt-4">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Pencil className="h-3.5 w-3.5" />}
                  onClick={() => openEditDialog(addr)}
                >
                  Edit
                </Button>
                {!addr.is_default ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={busyId === addr.id}
                    leftIcon={<Check className="h-3.5 w-3.5" />}
                    onClick={() => void handleSetDefault(addr.id)}
                  >
                    Set Default
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />}
                  onClick={() => setDeletingId(addr.id)}
                  className="ml-auto text-[#DC2626] hover:bg-[#FEF2F2]"
                >
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Address Dialog */}
      <Dialog
        open={dialogOpen}
        onClose={() => !submitting && setDialogOpen(false)}
        size="md"
        title={editing ? "Edit Address" : "Add Delivery Address"}
      >
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-4"
          noValidate
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label="Full Name"
              required
              error={form.formState.errors.full_name?.message}
            >
              <Input {...form.register("full_name")} placeholder="Recipient name" />
            </FormField>
            <FormField
              label="Phone Number"
              required
              error={form.formState.errors.phone?.message}
            >
              <Input {...form.register("phone")} placeholder="+91 98765 43210" />
            </FormField>
          </div>

          <FormField
            label="Address Line 1"
            required
            error={form.formState.errors.address_line_1?.message}
          >
            <Input
              {...form.register("address_line_1")}
              placeholder="House / Flat No., Building, Street"
            />
          </FormField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label="Address Line 2"
              error={form.formState.errors.address_line_2?.message}
            >
              <Input {...form.register("address_line_2")} placeholder="Optional" />
            </FormField>
            <FormField
              label="Locality"
              error={form.formState.errors.locality?.message}
            >
              <Input {...form.register("locality")} placeholder="Optional" />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField
              label="City"
              required
              error={form.formState.errors.city?.message}
            >
              <Input {...form.register("city")} />
            </FormField>
            <FormField
              label="State"
              required
              error={form.formState.errors.state?.message}
            >
              <Input {...form.register("state")} />
            </FormField>
            <FormField
              label="PIN / Postal Code"
              required
              error={form.formState.errors.postal_code?.message}
            >
              <Input {...form.register("postal_code")} />
            </FormField>
          </div>

          <FormField
            label="Country"
            required
            error={form.formState.errors.country?.message}
          >
            <Input {...form.register("country")} />
          </FormField>

          <Checkbox
            label="Set as default delivery address"
            checked={Boolean(form.watch("is_default"))}
            onCheckedChange={(checked) => form.setValue("is_default", checked)}
          />

          <div className="flex justify-end gap-2.5 pt-2">
            <Button
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              {editing ? "Save Changes" : "Add Address"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingId)}
        onClose={() => setDeletingId(null)}
        onConfirm={handleConfirmDelete}
        tone="danger"
        title="Delete this address?"
        description="This saved address will be permanently removed from your account. Existing past orders keep their own immutable address snapshot."
        confirmLabel="Delete Address"
        loading={Boolean(deletingId && busyId === deletingId)}
      />
    </div>
  );
}
