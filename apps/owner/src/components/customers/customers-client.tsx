"use client";

import * as React from "react";
import Link from "next/link";
import { Eye, Search, Users } from "lucide-react";
import { formatCurrency, formatPhoneForDisplay } from "@spread/shared";
import {
  Card,
  EmptyState,
  Input,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@spread/ui";
import { formatDate, formatNumber } from "@/lib/format";
import type { OwnerCustomerRow } from "@/lib/owner-data";

const PAGE_SIZE = 20;

export function CustomersClient({
  customers,
  currency,
}: {
  customers: OwnerCustomerRow[];
  currency: string;
}) {
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => {
      const normalizedQueryDigits = q.replace(/\D/g, "");
      const phoneDigits = (c.phone ?? "").replace(/\D/g, "");
      return (
        c.full_name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.phone ?? "").toLowerCase().includes(q) ||
        (normalizedQueryDigits.length > 0 && phoneDigits.includes(normalizedQueryDigits))
      );
    });
  }, [customers, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  React.useEffect(() => {
    setPage(1);
  }, [search]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink-primary">Customers</h2>
        <p className="mt-0.5 text-sm text-ink-secondary">
          Privacy-respecting directory of registered storefront customers and lifetime order spend.
        </p>
      </div>

      <Card padding="sm">
        <div className="max-w-md">
          <Input
            placeholder="Search by name, email, or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title={customers.length === 0 ? "No registered customers yet" : "No matching customers"}
          description={
            customers.length === 0
              ? "Customer profiles will appear here as shoppers create accounts on the Famous Fashion Hub storefront."
              : "Try searching with a different name, email, or phone number."
          }
        />
      ) : (
        <div className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Registered</TableHead>
                <TableHead align="right">Total Orders</TableHead>
                <TableHead align="right">Total Spending</TableHead>
                <TableHead align="right">Profile</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageItems.map((customer) => (
                <TableRow key={customer.id}>
                  <TableCell>
                    <Link
                      href={`/customers/${customer.id}`}
                      className="font-medium text-ink-primary hover:text-accent"
                    >
                      {customer.full_name}
                    </Link>
                    {customer.email ? (
                      <p className="text-xs text-ink-secondary">{customer.email}</p>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-xs text-ink-secondary">
                    {formatPhoneForDisplay(customer.phone) || "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-ink-secondary">
                    {formatDate(customer.created_at)}
                  </TableCell>
                  <TableCell numeric className="font-medium">
                    {formatNumber(customer.total_orders)}
                  </TableCell>
                  <TableCell numeric className="font-semibold">
                    {formatCurrency(customer.total_spending, currency)}
                  </TableCell>
                  <TableCell align="right">
                    <Link
                      href={`/customers/${customer.id}`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-border-subtle bg-bg-primary px-2.5 text-xs font-medium text-ink-primary hover:bg-bg-secondary"
                    >
                      <Eye className="h-3.5 w-3.5 text-ink-secondary" />
                      View
                    </Link>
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
            itemLabel="customers"
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}
