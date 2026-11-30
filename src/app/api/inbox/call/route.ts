import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Lets an agent log "I called this customer by phone" — stamps
// wa_bot.leads.last_call_at and drops a note into the conversation thread
// (via crm_mark_called) so it's visible in both the lead list and the chat.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const { uid } = await request.json().catch(() => ({}));
  if (!uid) {
    return NextResponse.json({ error: "uid is required." }, { status: 400 });
  }

  const { error } = await supabase.rpc("crm_mark_called", { p_uid: uid });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}

// Undo a call that was logged by mistake: removes the latest call note and
// rolls last_call_at back to the previous call (or clears it).
export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  const { uid } = await request.json().catch(() => ({}));
  if (!uid) {
    return NextResponse.json({ error: "uid is required." }, { status: 400 });
  }
  const { error } = await supabase.rpc("crm_unmark_called", { p_uid: uid });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
