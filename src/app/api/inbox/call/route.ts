import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { futureTime } from "@/lib/today";

// Lets an agent log "I called this customer by phone" — stamps
// wa_bot.leads.last_call_at and drops a note into the conversation thread
// (via crm_mark_called) so it's visible in both the lead list and the chat.
// `next` is when the customer asked to be called again: it becomes a task and a reminder.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const { uid, note, at, next } = await request.json().catch(() => ({}));
  if (!uid) {
    return NextResponse.json({ error: "uid is required." }, { status: 400 });
  }
  const when = at ? new Date(at) : null;
  if (when && Number.isNaN(when.getTime())) {
    return NextResponse.json({ error: "Bad call time." }, { status: 400 });
  }

  const nextAt = futureTime(next);
  if (nextAt === "bad") return NextResponse.json({ error: "ميعاد المكالمة الجاية لازم يكون لسه جاي." }, { status: 400 });

  const { data, error } = await supabase.rpc("crm_mark_called", {
    p_uid: uid,
    p_note: typeof note === "string" ? note.slice(0, 2000) : null,
    p_at: when ? when.toISOString() : null,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  if (nextAt) {
    const { data: tag, error: e } = await supabase.rpc("crm_quick_status", { p_uid: uid, p_status: "needs_call", p_at: nextAt.toISOString() });
    return NextResponse.json({ ok: true, message: data, tag: tag ?? null, nextError: e?.message });
  }
  return NextResponse.json({ ok: true, message: data });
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
