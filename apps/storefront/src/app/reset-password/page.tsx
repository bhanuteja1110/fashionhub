import { redirect } from "next/navigation";

/**
 * Storefront customer authentication uses passwordless mobile OTP,
 * so legacy password reset links redirect cleanly to mobile sign-in.
 */
export default function ResetPasswordPage() {
  redirect("/login");
}
