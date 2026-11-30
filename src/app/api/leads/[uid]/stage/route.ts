import { NextResponse } from "next/server";
import { denyUnlessOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function PATCH(request: Request, { params }: { params: Promise<{ uid: string }> }) {
  const denied = await denyUnlessOwner();
  if (denied) return denied;

  const { uid } = await params;
  const { stage } = await request.json().catch(() => ({}));
  if (!stage) {
    return NextResponse.json({ error: "stage is required." }, { status: 400 });
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("crm_update_stage", { p_uid: uid, p_stage: stage });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
