import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const { uid } = await request.json().catch(() => ({}));
  if (!uid) {
    return NextResponse.json({ error: "uid is required." }, { status: 400 });
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("crm_mark_read", { p_uid: uid });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
