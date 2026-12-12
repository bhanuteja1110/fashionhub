import { after, NextResponse } from "next/server";
import { storeSettingsSchema } from "@spread/shared";
import { requireOwnerApi, requireOwnerOrStaffApi } from "@/lib/owner-auth";
import { getServerIntegrationStatus } from "@/lib/owner-data";
import { revalidateStorefront } from "@/lib/revalidate-storefront";

const FORBIDDEN_SECRET_KEYS = [
  "key_secret",
  "razorpay_key_secret",
  "webhook_secret",
  "razorpay_webhook_secret",
  "secret",
];

export async function GET() {
  const auth = await requireOwnerOrStaffApi();
  if (!auth.ok) return auth.response;

  const { data: settings } = await auth.supabase
    .from("store_settings")
    .select("*")
    .limit(1)
    .maybeSingle();

  return NextResponse.json({
    settings,
    integrations: getServerIntegrationStatus(),
  });
}

export async function PATCH(request: Request) {
  const auth = await requireOwnerApi();
  if (!auth.ok) return auth.response;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  // Explicitly reject any attempt to persist secret payment keys in store_settings
  const rawPayment = body.payment_settings;
  if (rawPayment && typeof rawPayment === "object" && !Array.isArray(rawPayment)) {
    for (const forbiddenKey of FORBIDDEN_SECRET_KEYS) {
      if (forbiddenKey in rawPayment) {
        return NextResponse.json(
          {
            error:
              "Payment API secrets and webhook secrets must never be saved in store settings. Configure them via server environment variables.",
          },
          { status: 400 }
        );
      }
    }
  }

  const parsed = storeSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid store settings." },
      { status: 400 }
    );
  }

  const sanitizedPaymentSettings = {
    cod_enabled: parsed.data.payment_settings.cod_enabled,
    online_enabled: parsed.data.payment_settings.online_enabled,
    razorpay_enabled: parsed.data.payment_settings.razorpay_enabled,
    cod_max_order_amount: parsed.data.payment_settings.cod_max_order_amount ?? null,
    cod_min_advance_amount: parsed.data.payment_settings.cod_min_advance_amount ?? 0,
  };

  const payload = {
    ...parsed.data,
    payment_settings: sanitizedPaymentSettings,
  };

  const { data: existing } = await auth.supabase
    .from("store_settings")
    .select("id")
    .limit(1)
    .maybeSingle();

  let saved;
  let saveError;

  if (existing) {
    const res = await auth.supabase
      .from("store_settings")
      .update(payload)
      .eq("id", existing.id)
      .select("*")
      .single();
    saved = res.data;
    saveError = res.error;
  } else {
    const res = await auth.supabase
      .from("store_settings")
      .insert({ ...payload, singleton_key: true })
      .select("*")
      .single();
    saved = res.data;
    saveError = res.error;
  }

  if (saveError || !saved) {
    return NextResponse.json(
      { error: saveError?.message || "Failed to save store settings." },
      { status: 400 }
    );
  }

  after(async () => {
    try {
      await revalidateStorefront({
        paths: [
          "/",
          "/shop",
          "/about",
          "/contact",
          "/faq",
          "/policies/privacy",
          "/policies/terms",
          "/policies/shipping",
          "/policies/returns",
        ],
        type: "settings",
      });
    } catch (err) {
      console.error("[owner/api/settings] Storefront revalidation failed:", err);
    }
  });

  return NextResponse.json({
    settings: saved,
    integrations: getServerIntegrationStatus(),
  });
}
