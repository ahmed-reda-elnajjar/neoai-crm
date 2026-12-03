import { requireRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { InsightsActions } from "@/components/InsightsActions";

type LossBreakdownRow = {
  analyzed_count: number;
  converted_count: number;
  not_converted_count: number;
  loss_reason: string | null;
  loss_reason_count: number;
};

export default async function InsightsPage() {
  await requireRole(ACCESS.insights);

  const supabase = await createClient();
  const [{ data: breakdown }, { data: stats }] = await Promise.all([
    supabase.rpc("crm_insights_summary"),
    supabase.rpc("crm_dashboard_stats"),
  ]);

  const analyzedCount = breakdown?.[0]?.analyzed_count ?? 0;
  const convertedCount = breakdown?.[0]?.converted_count ?? 0;
  const notConvertedCount = breakdown?.[0]?.not_converted_count ?? 0;
  const rows: LossBreakdownRow[] = breakdown ?? [];
  const maxCount = Math.max(1, ...rows.map((b) => Number(b.loss_reason_count ?? 0)));
  const conversionRate = analyzedCount ? Math.round((convertedCount / analyzedCount) * 100) : 0;

  return (
    <div className="p-5 md:p-8 flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-bold text-[var(--navy)]">AI Insights</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          An AI reads every conversation to explain why customers do — or don&apos;t — convert
        </p>
      </div>

      <InsightsActions />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        <div className="bg-white rounded-2xl shadow-sm p-4">
          <div className="text-xs text-gray-500">Conversations analyzed</div>
          <div className="text-2xl font-bold mt-1">{analyzedCount}</div>
        </div>
        <div className="bg-white rounded-2xl shadow-sm p-4">
          <div className="text-xs text-gray-500">Converted</div>
          <div className="text-2xl font-bold mt-1 text-[var(--success)]">{convertedCount}</div>
        </div>
        <div className="bg-white rounded-2xl shadow-sm p-4">
          <div className="text-xs text-gray-500">Didn&apos;t convert</div>
          <div className="text-2xl font-bold mt-1 text-[var(--danger)]">{notConvertedCount}</div>
        </div>
        <div className="bg-white rounded-2xl shadow-sm p-4">
          <div className="text-xs text-gray-500">Conversion rate</div>
          <div className="text-2xl font-bold mt-1">{conversionRate}%</div>
        </div>
      </div>

      <div className="bg-white rounded-2xl p-5">
        <div className="text-sm font-bold mb-1">Why customers don&apos;t subscribe</div>
        <p className="text-[12px] text-gray-500 mb-3.5">Breakdown of AI-classified objection reasons across every lost lead</p>
        <div className="flex flex-col gap-2.5">
          {rows.map((b) => (
            <div key={b.loss_reason} className="flex items-center gap-2.5">
              <div className="w-40 text-xs text-gray-700 truncate">{b.loss_reason}</div>
              <div className="flex-1 bg-[var(--background)] rounded-md h-4">
                <div
                  className="h-full rounded-md bg-[var(--danger)]"
                  style={{ width: `${(Number(b.loss_reason_count) / maxCount) * 100}%` }}
                />
              </div>
              <div className="w-8 text-xs text-right">{b.loss_reason_count}</div>
            </div>
          ))}
          {(breakdown ?? []).length === 0 && (
            <p className="text-sm text-gray-400">
              No objection data yet — click &ldquo;Analyze new conversations&rdquo; above.
            </p>
          )}
        </div>
      </div>

      <div className="bg-[var(--navy)] rounded-2xl p-5 text-white">
        <div className="text-sm font-bold mb-1">Company-wide read</div>
        <p className="text-[12.5px] text-white/70">
          {stats?.[0]?.total_leads ?? 0} total leads, {stats?.[0]?.confirmed ?? 0} confirmed, and{" "}
          {analyzedCount} conversations have AI analysis on file. Re-run analysis any time new messages
          come in — it only processes conversations that changed since their last pass.
        </p>
      </div>
    </div>
  );
}
