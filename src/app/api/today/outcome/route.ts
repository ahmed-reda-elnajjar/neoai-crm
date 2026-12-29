import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { denyUnlessRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { closeNote, futureTime, OUTCOMES, WEEK_TRIES, type Outcome } from "@/lib/today";

// One tap after a call on "شغلي النهارده": logs the call, then sets the next step.
// Uses the same database functions as the inbox buttons, so permissions, "taken by"
// checks and the chat notes behave exactly the same.
export async function POST(request: Request) {
  const denied = await denyUnlessRole(ACCESS.today);
  if (denied) return denied;

  const body = await request.json().catch(() => ({}));
  const uids: string[] = Array.isArray(body.uids) ? body.uids.filter((u: unknown) => typeof u === "string").slice(0, 5) : [];
  if (uids.length && body.outcome === "comment") return logComment(uids, body);
  const outcome = body.outcome as Outcome;
  if (!uids.length || !Object.hasOwn(OUTCOMES, outcome)) {
    return NextResponse.json({ error: "البيانات ناقصة." }, { status: 400 });
  }
  const o = OUTCOMES[outcome];
  const when = body.at ? new Date(body.at) : null;
  if (when && Number.isNaN(when.getTime())) return NextResponse.json({ error: "الميعاد مش مظبوط." }, { status: 400 });
  if (o.needsTime && !when && !(o.canClose && body.close)) {
    return NextResponse.json({ error: "اختار ميعاد الخطوة الجاية." }, { status: 400 });
  }

  const comment = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "";
  // The comment was already saved as a call from this card: only set the next step, don't count a second call.
  // An unanswered call is always logged, because the round of 6 is counted from the call notes.
  const logged = body.logged === true && outcome !== "no_answer";
  if (o.comment && !logged && comment.length < 3) return NextResponse.json({ error: "اكتب كومنت عن المكالمة الأول." }, { status: 400 });
  // Last unanswered call of the week: closes it, with the number of calls in the note.
  const closing = outcome === "no_answer" && body.close === true;
  const calls = Number(body.calls);
  if (closing && !(Number.isInteger(calls) && calls >= WEEK_TRIES && calls < 50)) return NextResponse.json({ error: "البيانات ناقصة." }, { status: 400 });

  // Preview deployments share the live database, so there the buttons only pretend.
  if (process.env.VERCEL_ENV === "preview") return NextResponse.json({ ok: true, trial: true });

  const base = closing ? closeNote(calls) : o.note;
  const note = comment ? `${base} - ${comment}` : base;
  const weekly = outcome === "no_answer" && body.weekly === true; // already closed: only log the call
  const status =
    outcome === "subscribed"
      ? "subscribed"
      : outcome === "price" && !when
        ? "price_too_high"
        : outcome === "not_interested" || outcome === "wrong_number" || closing
          ? "not_interested"
          : outcome === "no_answer"
            ? when
              ? "needs_call"
              : "clear"
            : "needs_followup";

  const supabase = await createClient();
  const { error } = await supabase.rpc(logged ? "crm_claim_lead" : "crm_mark_called", logged ? { p_uid: uids[0] } : { p_uid: uids[0], p_note: note, p_at: null });
  if (error) {
    const taken = error.message.startsWith("taken by ");
    return NextResponse.json({ error: taken ? error.message.replace("taken by ", "العميل ده بقى مع ") : error.message, taken }, { status: taken ? 409 : 400 });
  }
  // The customer's other records get the same next step, so they don't come back as a second card.
  const failed: string[] = [];
  for (const uid of weekly ? [] : uids) {
    const { error: e } = await supabase.rpc("crm_quick_status", { p_uid: uid, p_status: status, p_at: when?.toISOString() ?? null });
    if (e) failed.push(e.message);
  }
  // Keep the pipeline in step for customers who stay open.
  const stage = outcome === "will_pay" ? "negotiating" : outcome === "interested" || outcome === "price" ? "interested" : null;
  if (stage && status === "needs_followup") {
    const { error: e } = await supabase.rpc("crm_update_stage", { p_uid: uids[0], p_stage: stage });
    if (e) failed.push(e.message);
  } else if (outcome === "no_answer" && !closing && !weekly && body.stage === "new") {
    const { error: e } = await supabase.rpc("crm_update_stage", { p_uid: uids[0], p_stage: "contacted" });
    if (e) failed.push(e.message);
  }
  if (failed.length) {
    return NextResponse.json({ error: `المكالمة اتسجلت، بس الخطوة الجاية ما اتحفظتش: ${failed[0]}`, logged: true }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

// A comment saved on its own is a logged call, exactly like "اتصال" in the inbox: it lands in the
// chat, stamps last_call_at, counts in the reports, and makes an unassigned customer the caller's.
// With `at`, the customer asked to be called then: it becomes a task and a reminder at that time.
async function logComment(uids: string[], body: { note?: unknown; clear?: unknown; at?: unknown }) {
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "";
  if (note.length < 3) return NextResponse.json({ error: "اكتب كومنت عن المكالمة الأول." }, { status: 400 });
  const at = futureTime(body.at);
  if (at === "bad") return NextResponse.json({ error: "ميعاد المكالمة الجاية لازم يكون لسه جاي." }, { status: 400 });
  if (process.env.VERCEL_ENV === "preview") return NextResponse.json({ ok: true, trial: true });

  const supabase = await createClient();
  const { error } = await supabase.rpc("crm_mark_called", { p_uid: uids[0], p_note: note, p_at: null });
  if (error) {
    const taken = error.message.startsWith("taken by ");
    return NextResponse.json({ error: taken ? error.message.replace("taken by ", "العميل ده بقى مع ") : error.message, taken }, { status: taken ? 409 : 400 });
  }
  if (at) {
    const failed: string[] = [];
    for (const uid of uids) {
      const { error: e } = await supabase.rpc("crm_quick_status", { p_uid: uid, p_status: "needs_call", p_at: at.toISOString() });
      if (e) failed.push(e.message);
    }
    return failed.length ? NextResponse.json({ ok: true, nextError: failed[0] }) : NextResponse.json({ ok: true });
  }
  // Today's (or an overdue) follow-up is done now; a later appointment stays.
  if (body.clear === true) {
    for (const uid of uids) {
      const { error: e } = await supabase.rpc("crm_quick_status", { p_uid: uid, p_status: "clear", p_at: null });
      if (e) console.error("today comment: follow-up not cleared", e.message);
    }
  }
  return NextResponse.json({ ok: true });
}
