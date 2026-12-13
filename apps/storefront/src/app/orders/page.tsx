import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default function OrdersRedirectPage() {
  redirect("/account/orders");
}
