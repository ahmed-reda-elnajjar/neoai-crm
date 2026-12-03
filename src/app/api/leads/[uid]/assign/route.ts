import { NextResponse } from "next/server";
import { denyUnlessRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";

export async function PATCH(request: Request, { params }: { params: Promise<{ uid: string }> }) {
  const denied = await denyUnlessRole(ACCESS.assign);
  if (denied) return denied;

  const { uid } = await params;
  const { agentId } = await request.json().catch(() => ({}));

  const supabase = await createClient();
  const { error } = await supabase.rpc("crm_assign_agent", { p_uid: uid, p_agent: agentId || null });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
