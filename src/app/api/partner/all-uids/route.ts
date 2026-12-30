import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { partnerUidMap } from "@/lib/partners";

// IDs of customers that came through any partner, so the main Sales Inbox can leave them out
// (they are worked in the partner's own inbox). IDs only: no names, phones or chats.
export async function GET() {
  const session = await getSession();
  if (!session || session.role === "partner") return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const map = await partnerUidMap().catch(() => new Map<string, string>());
  return NextResponse.json({ uids: [...map.keys()] }, { headers: { "Cache-Control": "no-store" } });
}
