import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { withoutPastEvents } from "@/lib/pastEvents";
import { STAGES, type LeadOverview } from "@/lib/types";
import { PipelineCard } from "@/components/PipelineCard";

export default async function PipelinePage() {
  const session = await requireRole(ACCESS.pipeline);

  const supabase = await createClient();
  const { data } = await supabase.rpc("crm_list_leads");
  const leads: LeadOverview[] = withoutPastEvents(data as LeadOverview[] | null);

  const columns = STAGES.filter((s) => s.value !== "lost");
  const lost = leads.filter((l) => l.stage === "lost");

  return (
    <div className="p-5 md:p-8 flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-bold text-[var(--navy)]">Pipeline</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          {session.isManager
            ? `${leads.length} leads · moving a card updates the lead everywhere else in the CRM`
            : `عملاءك: ${leads.length} · حرّك العميل للمرحلة اللي وصلها`}
        </p>
      </div>

      <div className="flex gap-4 overflow-x-auto pb-2">
        {columns.map((col) => {
          const items = leads.filter((l) => l.stage === col.value);
          return (
            <div key={col.value} className="bg-white rounded-2xl p-3.5 w-[260px] shrink-0 flex flex-col gap-2.5">
              <div className="flex items-center justify-between px-1">
                <span className="text-[13px] font-bold">{col.label}</span>
                <span className="text-[11px] bg-[var(--background)] rounded-full px-2 py-0.5 font-semibold text-gray-600">
                  {items.length}
                </span>
              </div>
              <div className="flex flex-col gap-2.5 min-h-[40px]">
                {items.map((lead) => (
                  <PipelineCard key={lead.uid} lead={lead} />
                ))}
                {items.length === 0 && (
                  <div className="text-[11px] text-gray-300 text-center py-4">No leads</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {lost.length > 0 && (
        <div className="bg-white rounded-2xl p-4">
          <div className="text-[13px] font-bold mb-2.5 text-[var(--danger)]">
            Lost ({lost.length}) — see AI Insights for why
          </div>
          <div className="flex flex-wrap gap-2">
            {lost.map((lead) => (
              <Link
                key={lead.uid}
                href={`/leads/${lead.uid}`}
                className="text-[12px] bg-red-50 text-red-700 rounded-lg px-3 py-1.5"
              >
                {lead.name || lead.uid}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
