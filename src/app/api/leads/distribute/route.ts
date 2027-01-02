import { NextResponse } from "next/server";
import { denyUnlessRole } from "@/lib/auth";
import { ACCESS, type Agent, type LeadOverview } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { withoutPastEvents } from "@/lib/pastEvents";
import { allRows } from "@/lib/todayData";

// Spreads every unassigned customer evenly across the sales agents: each one, oldest first, goes
// to whoever has the fewest open customers. People from a free event that is over are left out.
export async function POST() {
  const denied = await denyUnlessRole(ACCESS.assign);
  if (denied) return denied;

  const supabase = await createClient();
  try {
    const [all, { data: agents, error }] = await Promise.all([
      allRows<LeadOverview>((a, b) => supabase.rpc("crm_list_leads").range(a, b)),
      supabase.rpc("crm_list_agents"),
    ]);
    if (error) throw new Error(error.message);
    const work = withoutPastEvents(all);
    const reps = ((agents ?? []) as Agent[])
      .filter((a) => a.role === "agent")
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((a) => ({
        id: a.user_id,
        open: work.filter((l) => l.assigned_agent === a.user_id && l.stage !== "confirmed" && l.stage !== "lost").length,
        uids: [] as string[],
      }));
    if (!reps.length) return NextResponse.json({ ok: true, assigned: 0 });

    const free = work.filter((l) => !l.assigned_agent).sort((a, b) => a.created_at.localeCompare(b.created_at));
    for (const l of free) {
      const rep = reps.reduce((min, r) => (r.open < min.open ? r : min));
      rep.uids.push(l.uid);
      if (l.stage !== "confirmed" && l.stage !== "lost") rep.open++;
    }
    for (const r of reps.filter((x) => x.uids.length)) {
      const { error: failed } = await supabase.rpc("crm_bulk_assign", { p_uids: r.uids, p_agent: r.id });
      if (failed) throw new Error(failed.message);
    }
    return NextResponse.json({ ok: true, assigned: free.length });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
