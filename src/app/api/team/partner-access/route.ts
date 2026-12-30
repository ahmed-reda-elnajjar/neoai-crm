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
  // public.crm_partner_set_access (wa_bot is not exposed to the API).
  const { data, error } = await createServiceClient().rpc("crm_partner_set_access", {
    p_user: userId,
    p_slug: slug,
    p_allowed: body.allowed,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (data === "not_found") return NextResponse.json({ error: "Team member not found." }, { status: 404 });
  if (data === "owner") return NextResponse.json({ error: "The owner always has access." }, { status: 400 });
  return NextResponse.json({ ok: true });
}
