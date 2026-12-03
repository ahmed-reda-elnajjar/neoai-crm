import { NextResponse } from "next/server";
import { denyUnlessOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// Owner chooses how new customers reach the sales team (manual / by course / first to reply).
export async function POST(request: Request) {
  const denied = await denyUnlessOwner();
  if (denied) return denied;

  const { mode, routes } = await request.json().catch(() => ({}));
  if (!["manual", "by_course", "first_reply"].includes(mode)) {
    return NextResponse.json({ error: "Pick a mode." }, { status: 400 });
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("crm_set_assignment", {
    p_mode: mode,
    p_routes: Array.isArray(routes) ? routes.slice(0, 200) : [],
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, stillUnassigned: data });
}
