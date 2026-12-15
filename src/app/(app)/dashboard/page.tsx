import { requireRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { dayKey } from "@/lib/activity";
import { DailyCalendar, daysBackTo, monthOf, type CallRow, type ReportRow } from "@/components/DailyCalendar";

function Card({ label, value, hint, hintColor }: { label: string; value: string; hint?: string; hintColor?: string }) {
  return (
    <div className="bg-white rounded-2xl shadow-sm p-4">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="text-2xl font-bold mt-1">{value}</div>
      {hint && <div className={`text-[11px] mt-1 ${hintColor ?? "text-gray-500"}`}>{hint}</div>}
    </div>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; day?: string }>;
}) {
  const sp = await searchParams;
  const session = await requireRole(ACCESS.dashboard);
  // A sales agent gets only their own reports (calendar, calls, monthly), no company-wide numbers.
  const mine = session.role === "agent";

  // Daily report calendar: which month is shown and which day is open.
  const today = dayKey(new Date());
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) && sp.month <= monthOf(today) ? sp.month : monthOf(today);
  const day =
    sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) && monthOf(sp.day) === month && sp.day <= today
      ? sp.day
      : month === monthOf(today)
        ? today
        : `${month}-01`;
  const calHref = (p: { month?: string; day?: string }) => {
    const q = new URLSearchParams();
    if (p.month) q.set("month", p.month);
    if (p.day) q.set("day", p.day);
    return `/dashboard?${q.toString()}#daily`;
  };

  const monthEnd = `${month}-${String(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()).padStart(2, "0")}`;
  const supabase = await createClient();
  const [{ data: statsRows }, { data: leads }, { data: report }, { data: callRows }] = await Promise.all([
    mine ? Promise.resolve({ data: null }) : supabase.rpc("crm_dashboard_stats"),
    mine ? Promise.resolve({ data: null }) : supabase.rpc("crm_list_leads"),
    supabase.rpc("crm_daily_report", { p_days: daysBackTo(month, today) }),
    supabase.rpc("crm_calls_report", { p_from: `${month}-01`, p_to: monthEnd < today ? monthEnd : today }),
  ]);
  const reportRows = ((report ?? []) as ReportRow[]).map((r) => ({ ...r, handlers: r.handlers ?? [], call_log: r.call_log ?? [] }));
  const calls = (callRows ?? []) as CallRow[];

  if (mine) {
    return (
      <div className="p-5 md:p-8 flex flex-col gap-5" dir="rtl">
        <div>
          <h1 className="text-xl font-bold text-[var(--navy)]">تقاريري</h1>
          <p className="text-sm text-gray-500 mt-0.5">عملاءك ومكالماتك إنت بس: كل يوم وكل شهر</p>
        </div>
        <DailyCalendar rows={reportRows} calls={calls} mine month={month} day={day} today={today} hrefFor={calHref} />
      </div>
    );
  }

  const stats = statsRows?.[0];
  const byStage: Record<string, number> = {};
  for (const l of leads ?? []) {
    byStage[l.stage] = (byStage[l.stage] ?? 0) + 1;
  }
  const total = leads?.length ?? 0;
  const stageOrder = ["new", "contacted", "interested", "negotiating", "confirmed"];
  const stageLabels: Record<string, string> = {
    new: "New",
    contacted: "Contacted",
    interested: "Interested",
    negotiating: "Negotiating",
    confirmed: "Confirmed ✓",
  };

  const avgReplySeconds = stats?.avg_first_reply_seconds ? Math.round(Number(stats.avg_first_reply_seconds)) : null;
  const avgReplyLabel = avgReplySeconds
    ? avgReplySeconds < 60
      ? `${avgReplySeconds}s`
      : `${Math.round(avgReplySeconds / 60)} min`
    : "—";

  return (
    <div className="p-5 md:p-8 flex flex-col gap-5 md:gap-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-xl font-bold text-[var(--navy)]">Dashboard</h1>
          <p className="text-sm text-gray-500 mt-0.5">Live from every lead and message in the system</p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] rounded-xl px-4 py-2.5 text-[12.5px] text-gray-800">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)] shadow-[0_0_0_3px_rgba(22,163,74,0.15)]" />
        <span>
          <strong>Live, system-wide:</strong> every number below is queried straight from the Sales
          Inbox, Leads and Pipeline — nothing is entered by hand.
        </span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 md:gap-4">
        <Card label="Total leads" value={String(stats?.total_leads ?? total)} />
        <Card label="New today" value={String(stats?.new_today ?? 0)} />
        <Card label="Confirmed" value={String(stats?.confirmed ?? 0)} hint="won" hintColor="text-[var(--success)]" />
        <Card label="Lost" value={String(stats?.lost ?? 0)} hint="objections tracked in Insights" hintColor="text-[var(--danger)]" />
        <Card label="Avg. first reply" value={avgReplyLabel} />
      </div>

      <DailyCalendar rows={reportRows} calls={calls} month={month} day={day} today={today} hrefFor={calHref} />

      <div className="bg-white rounded-2xl shadow-sm p-5">
        <div className="text-sm font-bold mb-3">Customer journey (live from Leads)</div>
        <div className="flex flex-col gap-2">
          {stageOrder.map((stage) => {
            const count = byStage[stage] ?? 0;
            const pct = total ? Math.round((count / total) * 100) : 0;
            return (
              <div key={stage} className="flex items-center gap-2.5">
                <div className="w-28 text-xs text-gray-700">{stageLabels[stage]}</div>
                <div className="flex-1 bg-[var(--background)] rounded-md h-4">
                  <div
                    className="h-full rounded-md bg-[var(--accent)]"
                    style={{ width: `${Math.max(pct, count ? 4 : 0)}%` }}
                  />
                </div>
                <div className="w-10 text-xs text-right">{count}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="bg-[var(--navy)] rounded-2xl p-5 text-white">
        <div className="text-sm font-bold mb-1">Want the "why"?</div>
        <div className="text-[12.5px] text-white/70 mb-3">
          Objection reasons, win reasons and AI suggestions live on the AI Insights screen.
        </div>
        <a
          href="/insights"
          className="inline-block bg-white text-[var(--navy)] text-[12.5px] font-semibold rounded-lg px-4 py-2"
        >
          Open AI Insights →
        </a>
      </div>
    </div>
  );
}
