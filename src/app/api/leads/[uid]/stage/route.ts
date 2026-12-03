import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function PATCH(request: Request, { params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params;
  const { stage } = await request.json().catch(() => ({}));
  if (!stage) {
    return NextResponse.json({ error: "stage is required." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const { error } = await supabase.rpc("crm_update_stage", { p_uid: uid, p_stage: stage });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
