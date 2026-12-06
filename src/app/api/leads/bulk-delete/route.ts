import { NextResponse } from "next/server";
import { denyUnlessRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// Owner permanently removes customers (e.g. test leads) with their messages and AI analysis.
export async function POST(request: Request) {
  const denied = await denyUnlessRole(["owner"]);
  if (denied) return denied;

  const { uids } = await request.json().catch(() => ({}));
  if (!Array.isArray(uids) || uids.length === 0 || uids.length > 500) {
    return NextResponse.json({ error: "Pick between 1 and 500 customers." }, { status: 400 });
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("crm_delete_leads", { p_uids: uids.map(String) });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, deleted: data });
}
