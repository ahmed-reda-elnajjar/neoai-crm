import { NextResponse } from "next/server";
import { denyUnlessOwner } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { partnerBySlug } from "@/lib/partners";

// Owner: turn one staff member's access to one partner's section (inbox + report) on or off.
export async function POST(request: Request) {
  const denied = await denyUnlessOwner();
  if (denied) return denied;
  const body = await request.json().catch(() => ({}));
  const userId = String(body.userId ?? "");
  const slug = String(body.slug ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !partnerBySlug(slug) || typeof body.allowed !== "boolean") {
    return NextResponse.json({ error: "Bad request." }, { status: 400 });
  }
  const db = createServiceClient().schema("wa_bot");
  const { data: agent } = await db.from("agents").select("role").eq("user_id", userId).maybeSingle();
  if (!agent) return NextResponse.json({ error: "Team member not found." }, { status: 404 });
  if (agent.role === "owner") return NextResponse.json({ error: "The owner always has access." }, { status: 400 });
  const { error } = await db
    .from("partner_access")
    .upsert({ user_id: userId, partner_slug: slug, allowed: body.allowed, updated_at: new Date().toISOString() });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
