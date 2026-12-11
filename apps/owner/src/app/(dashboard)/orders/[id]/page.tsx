import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { createOwnerServerClient } from "@/lib/supabase-server";
import { requireOwnerOrStaff } from "@/lib/owner-auth";
import { getOrderDetail } from "@/lib/owner-data";
import { OrderDetailClient } from "@/components/orders/order-detail-client";

export const dynamic = "force-dynamic";

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await requireOwnerOrStaff(`/orders/${id}`);
  const cookieStore = await cookies();
  const supabase = createOwnerServerClient(cookieStore);
  const detail = await getOrderDetail(supabase, id);

  if (!detail) {
    notFound();
  }

  return <OrderDetailClient detail={detail} isOwner={session.isOwner} />;
}
