import { NextResponse } from "next/server";
import { denyUnlessOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// Owner sets when a new customer counts as late, and the working hours that are counted.
export async function POST(request: Request) {
  const denied = await denyUnlessOwner();
  if (denied) return denied;

  const { minutes, from, to } = await request.json().catch(() => ({}));
  const whole = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
  if (!whole(minutes, 0, 600) || !whole(from, 0, 23) || !whole(to, 1, 24) || from >= to) {
    return NextResponse.json({ error: "Check the minutes (0–600) and the working hours." }, { status: 400 });
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("crm_set_late_rule", { p_minutes: minutes, p_from: from, p_to: to });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
