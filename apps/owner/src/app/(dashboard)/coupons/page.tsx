import { cookies } from "next/headers";
import { createOwnerServerClient } from "@/lib/supabase-server";
import { requireOwnerOrStaff } from "@/lib/owner-auth";
import { getCouponsListData } from "@/lib/owner-data";
import { CouponsClient } from "@/components/coupons/coupons-client";

export const dynamic = "force-dynamic";

export default async function CouponsPage() {
  const session = await requireOwnerOrStaff("/coupons");
  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);
  const { currency, coupons } = await getCouponsListData(supabase);

  return (
    <CouponsClient
      initialCoupons={coupons}
      currency={currency}
      canMutate={session.isOwner}
    />
  );
}
