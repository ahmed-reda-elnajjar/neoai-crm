import { requireRole } from "@/lib/auth";
import { ACCESS, type LeadOverview } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { dayKey } from "@/lib/activity";
import { buildQueue, CALLS_TARGET, type ActivityRow } from "@/lib/today";
import { TodayView, type TeamRow } from "@/components/TodayView";

type Member = { user_id: string; name: string; role: string };
type Rpc = (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

// The API returns at most 1,000 rows per request, and the customer list is close to that.
async function all<T>(page: Rpc): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ agent?: string }> }) {
  const sp = await searchParams;
  const session = await requireRole(ACCESS.today);
  const supabase = await createClient();
  const [leads, activity, { data: agentRows }] = await Promise.all([
    all<LeadOverview>((a, b) => supabase.rpc("crm_list_leads").range(a, b)),
    all<ActivityRow>((a, b) => supabase.rpc("crm_daily_report", { p_days: 366 }).range(a, b)),
    session.isManager ? supabase.rpc("crm_list_agents") : Promise.resolve({ data: [] }),
  ]);
  const rows = activity.map((r) => ({ ...r, call_log: r.call_log ?? [] }));

  const now = new Date();
  const today = dayKey(now);
  const queue = buildQueue(leads, rows, now);
  const callsBy = new Map<string, number>();
  for (const r of rows) for (const c of r.call_log) if (c.by && dayKey(c.at) === today) callsBy.set(c.by, (callsBy.get(c.by) ?? 0) + 1);

  const members = ((agentRows ?? []) as Member[]).filter((a) => a.role === "agent");
  const selected = session.isManager ? members.find((m) => m.user_id === sp.agent) : undefined;
  const mine = session.isManager
    ? selected
      ? queue.filter((i) => i.agentId === selected.user_id)
      : queue
    : queue.filter((i) => !i.agentId || i.agentId === session.userId);

  const count = (id: string | null, ...buckets: string[]) => queue.filter((i) => i.agentId === id && buckets.includes(i.bucket)).length;
  const row = (id: string | null, name: string): TeamRow => ({
    id,
    name,
    calls: callsBy.get(name) ?? 0,
    pay: count(id, "pay"),
    due: count(id, "due", "unread"),
    fresh: count(id, "fresh"),
    retry: count(id, "retry"),
  });
  const team: TeamRow[] = session.isManager ? [...members.map((m) => row(m.user_id, m.name)), row(null, "غير موزّع")] : [];

  const who = selected?.name ?? session.name;
  return (
    <TodayView
      key={selected?.user_id ?? "me"}
      items={mine}
      callsToday={session.isManager && !selected ? [...callsBy.values()].reduce((a, b) => a + b, 0) : (callsBy.get(who) ?? 0)}
      target={session.isManager && !selected ? CALLS_TARGET * Math.max(members.length, 1) : CALLS_TARGET}
      isManager={session.isManager}
      selected={selected ? { id: selected.user_id, name: selected.name } : null}
      team={team}
      trial={process.env.VERCEL_ENV === "preview"}
    />
  );
}
