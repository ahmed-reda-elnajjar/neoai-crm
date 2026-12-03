import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Pause Nourhan (AI) while a teammate is handling the chat, or hand it back.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { uid, on } = await request.json().catch(() => ({}));
  if (!uid || typeof on !== "boolean") {
    return NextResponse.json({ error: "uid and on are required." }, { status: 400 });
  }
  const { error } = await supabase.rpc("crm_set_takeover", { p_uid: uid, p_on: on });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
