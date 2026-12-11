import { NextResponse, type NextRequest } from "next/server";
import {
  buildRateLimitHeaders,
  createRateLimiter,
  getClientIp,
  isSupabaseConfigured,
  newsletterSubscribeSchema,
} from "@spread/shared";
import { getPublicSupabaseClient, getSafeErrorMessage } from "@/lib/supabase-helpers";

const newsletterRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 5,
});

export async function POST(request: NextRequest) {
  const rateLimit = newsletterRateLimiter.check(`newsletter:${getClientIp(request)}`);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many subscription requests. Please try again shortly." },
      { status: 429, headers: buildRateLimitHeaders(rateLimit) }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Newsletter subscription requires a configured Supabase backend." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const parsed = newsletterSubscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Enter a valid email address." },
      { status: 400 }
    );
  }

  const supabase = getPublicSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Store backend unavailable." }, { status: 503 });
  }

  const { error } = await supabase
    .from("newsletter_subscribers")
    .insert({ email: parsed.data.email });

  if (error) {
    // Gracefully treat duplicate email (23505) as already subscribed
    if (error.code === "23505") {
      return NextResponse.json({
        subscribed: true,
        alreadySubscribed: true,
        message: "You are already subscribed to Famous Fashion Hub updates.",
      });
    }

    return NextResponse.json(
      { error: getSafeErrorMessage(error, "Unable to subscribe right now.") },
      { status: 400 }
    );
  }

  return NextResponse.json(
    {
      subscribed: true,
      alreadySubscribed: false,
      message: "Subscribed. Thank you for joining Famous Fashion Hub.",
    },
    { status: 201 }
  );
}
