import { NextResponse } from "next/server";
import { denyUnlessOwner } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { MIN_PASSWORD } from "@/lib/loginId";

// Owner sets a new password for a teammate who forgot theirs.
export async function POST(request: Request) {
  const denied = await denyUnlessOwner();
  if (denied) return denied;

  const { userId, password } = await request.json().catch(() => ({}));
  if (!userId || typeof password !== "string" || password.length < MIN_PASSWORD) {
    return NextResponse.json({ error: `Password must be at least ${MIN_PASSWORD} characters.` }, { status: 400 });
  }

  const { error } = await createServiceClient().auth.admin.updateUserById(userId, { password });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
