import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured, newsletterSubscribeSchema } from "@spread/shared";
import { getPublicSupabaseClient, getSafeErrorMessage } from "@/lib/supabase-helpers";

export async function POST(request: NextRequest) {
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
        message: "You are already subscribed to SPREAD updates.",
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
      message: "Subscribed. Thank you for joining SPREAD.",
    },
    { status: 201 }
  );
}
