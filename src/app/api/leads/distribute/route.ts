import { NextResponse } from "next/server";
import { denyUnlessRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";

// Spreads every unassigned customer evenly across the sales agents.
export async function POST() {
  const denied = await denyUnlessRole(ACCESS.assign);
  if (denied) return denied;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("crm_distribute_unassigned");
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, assigned: data });
}
