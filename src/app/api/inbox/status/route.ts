import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const ALLOWED = ["not_interested", "price_too_high", "needs_call", "needs_followup", "subscribed", "clear"];

// One-tap status from the chat: updates the customer and logs a note in the chat.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { uid, status, at } = await request.json().catch(() => ({}));
  if (!uid || !ALLOWED.includes(status)) {
    return NextResponse.json({ error: "uid and a valid status are required." }, { status: 400 });
  }
  const when = at ? new Date(at) : null;
  if (when && Number.isNaN(when.getTime())) return NextResponse.json({ error: "Bad time." }, { status: 400 });

  const { data, error } = await supabase.rpc("crm_quick_status", {
    p_uid: uid,
    p_status: status,
    p_at: when ? when.toISOString() : null,
  });
  if (error) {
    const taken = error.message.startsWith("taken by ");
    return NextResponse.json(
      { error: taken ? error.message.replace("taken by ", "العميل ده بقى مع ") : error.message, taken },
      { status: taken ? 409 : 400 },
    );
  }
  return NextResponse.json({ ok: true, message: data });
}
