import * as React from "react";
import { cookies } from "next/headers";
import { createOwnerServerClient } from "@/lib/supabase-server";
import { requireOwnerOrStaff } from "@/lib/owner-auth";
import { getOrdersListData } from "@/lib/owner-data";
import { OrdersClient } from "@/components/orders/orders-client";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  await requireOwnerOrStaff("/orders");
  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);
  const { currency, orders } = await getOrdersListData(supabase);

  return (
    <React.Suspense fallback={null}>
      <OrdersClient orders={orders} currency={currency} />
    </React.Suspense>
  );
}
