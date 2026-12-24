import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { denyUnlessRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { isPast } from "@/lib/today";

// "فكّرني بميعاد": sets the exact time to come back to a customer, without logging a call.
export async function POST(request: Request) {
  const denied = await denyUnlessRole(ACCESS.today);
  if (denied) return denied;
  const body = await request.json().catch(() => ({}));
  const uids: string[] = Array.isArray(body.uids) ? body.uids.filter((u: unknown) => typeof u === "string").slice(0, 5) : [];
  const at = new Date(body.at ?? "");
  if (!uids.length || Number.isNaN(at.getTime())) return NextResponse.json({ error: "البيانات ناقصة." }, { status: 400 });
  if (isPast(at)) return NextResponse.json({ error: "الميعاد ده عدّى. اختار ميعاد جاي." }, { status: 400 });
  if (process.env.VERCEL_ENV === "preview") return NextResponse.json({ ok: true, trial: true });

  const supabase = await createClient();
  for (const uid of uids) {
    const { error } = await supabase.rpc("crm_quick_status", { p_uid: uid, p_status: "needs_followup", p_at: at.toISOString() });
    if (error) {
      const taken = error.message.startsWith("taken by ");
      if (uid !== uids[0] && taken) continue; // the customer's other record is with a teammate
      return NextResponse.json({ error: taken ? error.message.replace("taken by ", "العميل ده بقى مع ") : error.message, taken }, { status: taken ? 409 : 400 });
    }
  }
  const note = typeof body.note === "string" ? body.note.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  if (note) {
    const { data } = await supabase.rpc("crm_get_lead", { p_uid: uids[0] });
    const lead = Array.isArray(data) ? data[0] : data;
    // Only add to notes we could read, so nothing already written there is lost.
    if (lead) await supabase.rpc("crm_update_notes", { p_uid: uids[0], p_notes: [lead.notes, `منبّه: ${note}`].filter(Boolean).join("\n") });
  }
  return NextResponse.json({ ok: true });
}
