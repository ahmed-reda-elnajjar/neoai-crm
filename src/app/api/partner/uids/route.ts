import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { partnerLeads, partnersFor } from "@/lib/partners";

// Customer IDs that came through one partner, for that partner's inbox (staff with access only).
export async function GET(request: Request) {
  const slug = new URL(request.url).searchParams.get("slug") ?? "";
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const allowed = await partnersFor(session.role, session.userId);
  if (!allowed.some((p) => p.slug === slug)) {
    return NextResponse.json({ error: "You don't have access to this." }, { status: 403 });
  }
  const uids = (await partnerLeads()).filter((l) => l.partner_slug === slug).map((l) => l.uid);
  return NextResponse.json({ uids }, { headers: { "Cache-Control": "no-store" } });
}
