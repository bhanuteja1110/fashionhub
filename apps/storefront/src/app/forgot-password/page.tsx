import { redirect } from "next/navigation";

/**
 * Storefront customer authentication uses passwordless mobile OTP,
 * so legacy password recovery links redirect cleanly to mobile sign-in.
 */
export default function ForgotPasswordPage() {
  redirect("/login");
}
