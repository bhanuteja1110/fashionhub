import type { Metadata } from "next";
import { AddressesClient } from "@/components/addresses-client";
import { getUserAddresses } from "@/lib/storefront-data";
import { getCurrentUser } from "@/lib/supabase-helpers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Saved Addresses",
};

export default async function AccountAddressesPage() {
  const user = await getCurrentUser();
  if (!user) return null;

  const addresses = await getUserAddresses(user.id);
  return <AddressesClient initialAddresses={addresses} />;
}
