import { requireRole } from "@/lib/auth";
import { ACCESS, type LeadOverview } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { withoutPastEvents } from "@/lib/pastEvents";
import { dayKey } from "@/lib/activity";
import { buildPeople, buildPlan, isDayOff, repFor, type ActivityRow } from "@/lib/today";
import { targetOn } from "@/lib/targets";
import { allRows, getPlans, getReps, getSignals } from "@/lib/todayData";
import { TodayView, type Group } from "@/components/TodayView";

export const maxDuration = 60;

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ agent?: string }> }) {
  const sp = await searchParams;
  const session = await requireRole(ACCESS.today);
  const supabase = await createClient();
  const now = new Date();
  const day = dayKey(now);

  const [allLeads, report, saved] = await Promise.all([
    allRows<LeadOverview>((a, b) => supabase.rpc("crm_list_leads").range(a, b)),
    allRows<ActivityRow>((a, b) => supabase.rpc("crm_daily_report", { p_days: 366 }).range(a, b)),
    getPlans(supabase, day),
  ]);
  const leads = withoutPastEvents(allLeads);
  const activity = report.map((r) => ({ ...r, call_log: r.call_log ?? [] }));
  const [signals, reps] = await Promise.all([getSignals(supabase, leads, activity, now), getReps(supabase, leads, activity, now, session.isManager)]);
  const people = buildPeople(leads, activity, signals, now);

  const me = reps.find((r) => r.id === session.userId);
  const shown = session.isManager ? reps : [me ?? { id: session.userId ?? "me", name: session.name, active: true, open: 0, target: targetOn(session.name, day) }];
  const groups: Group[] = await Promise.all(
    shown.map(async (r) => {
      // Their own customers, plus their share of the chats nobody owns yet.
      const items = people.filter((i) => !i.foreign && (i.agentId ? i.agentId === r.id : repFor(i, reps) === r.id));
      let plan = saved?.get(r.id) ?? null;
      if (saved && !plan && !isDayOff(day)) {
        plan = buildPlan(items, now, r.target);
        const { data: n, error } = await supabase.rpc("crm_save_day_plan", {
          p_agent: r.id,
          p_items: plan.map((p) => ({ ...p, uid: items.find((i) => i.key === p.key)!.uid })),
        });
        // Someone else opened it at the same moment: use the times that were saved.
        if (!error && n === 0 && plan.length) plan = (await getPlans(supabase, day))?.get(r.id) ?? plan;
      }
      const inPlan = new Set(plan?.map((p) => p.key));
      return { id: r.id, name: r.name, target: r.target, plan, items: items.filter((i) => i.kind || i.firstTouchToday || i.dueAt || inPlan.has(i.key)) };
    }),
  );
  const repIds = new Set(reps.map((r) => r.id));
  const orphans = session.isManager ? people.filter((i) => i.kind && !i.foreign && i.agentId && !repIds.has(i.agentId)).length : 0;
  const foreign = session.isManager ? people.filter((i) => i.foreign).map((i) => ({ key: i.key, name: i.name, owner: i.agentName })) : [];

  return (
    <TodayView
      groups={groups}
      isManager={session.isManager}
      selected={session.isManager ? (groups.find((g) => g.id === sp.agent)?.id ?? null) : groups[0].id}
      orphans={orphans}
      foreign={foreign}
      day={day}
      dayOff={isDayOff(day)}
      trial={process.env.VERCEL_ENV === "preview"}
      canSend={process.env.VERCEL_ENV !== "preview"}
    />
  );
}
