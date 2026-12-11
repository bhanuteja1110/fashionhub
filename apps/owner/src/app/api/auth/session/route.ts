import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/owner-auth";

export async function GET() {
  const ctx = await getAuthContext();

  if (!ctx.configured) {
    return NextResponse.json(
      {
        configured: false,
        authenticated: false,
        authorized: false,
        isOwner: false,
        role: null,
        user: null,
      },
      { status: 200 }
    );
  }

  if (!ctx.authenticated || !ctx.user) {
    return NextResponse.json(
      {
        configured: true,
        authenticated: false,
        authorized: false,
        isOwner: false,
        role: null,
        user: null,
      },
      { status: 401 }
    );
  }

  return NextResponse.json(
    {
      configured: true,
      authenticated: true,
      authorized: ctx.isOwnerOrStaff,
      isOwner: ctx.isOwner,
      role: ctx.profile?.role ?? null,
      user: {
        id: ctx.user.id,
        email: ctx.user.email,
        full_name: ctx.profile?.full_name ?? "",
      },
    },
    { status: ctx.isOwnerOrStaff ? 200 : 403 }
  );
}
