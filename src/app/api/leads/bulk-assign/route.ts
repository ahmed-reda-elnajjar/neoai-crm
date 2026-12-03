import { NextResponse } from "next/server";
import { denyUnlessRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";

// Owner hands several customers to one teammate (or back to unassigned).
export async function POST(request: Request) {
  const denied = await denyUnlessRole(ACCESS.assign);
  if (denied) return denied;

  const { uids, agentId } = await request.json().catch(() => ({}));
  if (!Array.isArray(uids) || uids.length === 0 || uids.length > 1000) {
    return NextResponse.json({ error: "Pick at least one customer." }, { status: 400 });
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("crm_bulk_assign", { p_uids: uids.map(String), p_agent: agentId || null });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, updated: data });
}
