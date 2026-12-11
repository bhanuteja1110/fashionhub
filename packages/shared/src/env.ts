/**
 * Environment configuration and validation helpers for the Famous Fashion Hub platform.
 *
 * IMPORTANT:
 * - Never throws on module import when optional environment keys are unset.
 * - Server-only secrets are strictly isolated inside `getServerEnv()`.
 */

export interface PublicEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
  storeUrl: string;
  ownerUrl: string;
  enableGoogleOAuth: boolean;
}

export interface ServerEnv extends PublicEnv {
  supabaseServiceRoleKey: string;
  revalidationSecret: string;
  razorpayKeyId: string;
  razorpayKeySecret: string;
  razorpayWebhookSecret: string;
  emailProvider: string;
  emailProviderApiKey: string;
  emailFromAddress: string;
  ownerAlertEmail: string;
}

const PLACEHOLDER_MARKERS = [
  "your-project-ref",
  "your-supabase-anon-key",
  "your-supabase-service-role-key",
  "replace-with-a-long-random-secret",
];

function cleanEnvValue(value: string | undefined): string {
  return (value ?? "").trim();
}

function isRealValue(value: string): boolean {
  if (!value) return false;
  const lower = value.toLowerCase();
  return !PLACEHOLDER_MARKERS.some((marker) => lower.includes(marker));
}

function isValidHttpUrl(value: string): boolean {
  if (!isRealValue(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

export function getStoreUrl(): string {
  const configured = cleanEnvValue(process.env.NEXT_PUBLIC_STORE_URL);
  if (configured && isValidHttpUrl(configured)) {
    return stripTrailingSlash(configured);
  }
  return "http://localhost:3000";
}

export function getOwnerUrl(): string {
  const configured = cleanEnvValue(process.env.NEXT_PUBLIC_OWNER_URL);
  if (configured && isValidHttpUrl(configured)) {
    return stripTrailingSlash(configured);
  }
  return "http://localhost:3001";
}

export function isGoogleOAuthEnabled(): boolean {
  return cleanEnvValue(process.env.NEXT_PUBLIC_ENABLE_GOOGLE_OAUTH).toLowerCase() === "true";
}

export function getPublicEnv(): PublicEnv {
  return {
    supabaseUrl: cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL),
    supabaseAnonKey: cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    storeUrl: getStoreUrl(),
    ownerUrl: getOwnerUrl(),
    enableGoogleOAuth: isGoogleOAuthEnabled(),
  };
}

export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must only be called on the server.");
  }

  return {
    ...getPublicEnv(),
    supabaseServiceRoleKey: cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY),
    revalidationSecret: cleanEnvValue(process.env.REVALIDATION_SECRET),
    razorpayKeyId: cleanEnvValue(process.env.RAZORPAY_KEY_ID),
    razorpayKeySecret: cleanEnvValue(process.env.RAZORPAY_KEY_SECRET),
    razorpayWebhookSecret: cleanEnvValue(process.env.RAZORPAY_WEBHOOK_SECRET),
    emailProvider: cleanEnvValue(process.env.EMAIL_PROVIDER) || "resend",
    emailProviderApiKey: cleanEnvValue(process.env.EMAIL_PROVIDER_API_KEY),
    emailFromAddress: cleanEnvValue(process.env.EMAIL_FROM_ADDRESS),
    ownerAlertEmail: cleanEnvValue(process.env.OWNER_ALERT_EMAIL),
  };
}

export function isSupabaseConfigured(): boolean {
  const { supabaseUrl, supabaseAnonKey } = getPublicEnv();
  return isValidHttpUrl(supabaseUrl) && isRealValue(supabaseAnonKey);
}

export function isSupabaseAdminConfigured(): boolean {
  if (typeof window !== "undefined") return false;
  const { supabaseServiceRoleKey } = getServerEnv();
  return isSupabaseConfigured() && isRealValue(supabaseServiceRoleKey);
}

export function isRazorpayConfigured(): boolean {
  if (typeof window !== "undefined") return false;
  const { razorpayKeyId, razorpayKeySecret } = getServerEnv();
  return isRealValue(razorpayKeyId) && isRealValue(razorpayKeySecret);
}

export function isRazorpayWebhookConfigured(): boolean {
  if (typeof window !== "undefined") return false;
  const { razorpayWebhookSecret } = getServerEnv();
  return isRealValue(razorpayWebhookSecret);
}

export function isEmailConfigured(): boolean {
  if (typeof window !== "undefined") return false;
  const { emailProviderApiKey, emailFromAddress } = getServerEnv();
  return isRealValue(emailProviderApiKey) && isRealValue(emailFromAddress);
}

export function assertSupabasePublicEnv(): { supabaseUrl: string; supabaseAnonKey: string } {
  const { supabaseUrl, supabaseAnonKey } = getPublicEnv();
  if (!isValidHttpUrl(supabaseUrl) || !isRealValue(supabaseAnonKey)) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in your environment."
    );
  }
  return { supabaseUrl, supabaseAnonKey };
}

export function assertSupabaseAdminEnv(): { supabaseUrl: string; supabaseServiceRoleKey: string } {
  if (typeof window !== "undefined") {
    throw new Error("Supabase admin credentials cannot be accessed in the browser.");
  }
  const { supabaseUrl, supabaseServiceRoleKey } = getServerEnv();
  if (!isValidHttpUrl(supabaseUrl) || !isRealValue(supabaseServiceRoleKey)) {
    throw new Error(
      "Supabase admin client is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on the server."
    );
  }
  return { supabaseUrl, supabaseServiceRoleKey };
}
