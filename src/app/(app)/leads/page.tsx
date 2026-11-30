import Link from "next/link";
import { requireOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { LeadOverview } from "@/lib/types";

const STAGE_STYLE: Record<string, string> = {
  new: "bg-gray-100 text-gray-700",
  contacted: "bg-blue-100 text-blue-700",
  interested: "bg-green-100 text-green-700",
  negotiating: "bg-orange-100 text-orange-800",
  confirmed: "bg-gray-200 text-gray-700",
  lost: "bg-red-100 text-red-700",
};
const STAGE_LABEL: Record<string, string> = {
  new: "New",
  contacted: "Contacted",
  interested: "Interested",
  negotiating: "Negotiating",
  confirmed: "Confirmed ✓",
  lost: "Lost",
};

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; stage?: string }>;
}) {
  const { q, stage } = await searchParams;
  await requireOwner();

  const supabase = await createClient();
  const { data: leads } = await supabase.rpc("crm_list_leads", {
    p_stage: stage || null,
    p_search: q || null,
  });

  return (
    <div className="p-5 md:p-8 flex flex-col gap-5">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-xl font-bold text-[var(--navy)]">Leads</h1>
          <p className="text-sm text-gray-500 mt-0.5">{leads?.length ?? 0} total</p>
        </div>
      </div>

      <form className="bg-white rounded-2xl p-3.5 flex gap-2.5 flex-wrap items-center">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search by name or phone..."
          className="flex-1 min-w-[220px] px-3.5 py-2.5 border border-gray-200 rounded-lg text-sm outline-none"
        />
        <select name="stage" defaultValue={stage ?? ""} className="px-3 py-2.5 border border-gray-200 rounded-lg text-sm">
          <option value="">All statuses</option>
          {Object.entries(STAGE_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <button className="bg-[var(--navy)] text-white text-sm font-semibold rounded-lg px-4 py-2.5">
          Filter
        </button>
      </form>

      <div className="bg-white rounded-2xl overflow-hidden overflow-x-auto">
        <table className="w-full text-sm border-collapse min-w-[720px]">
          <thead>
            <tr className="bg-gray-50 text-left text-gray-500">
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Phone</th>
              <th className="px-4 py-3 font-semibold">Source / Course</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Last activity</th>
              <th className="px-4 py-3 font-semibold">Agent</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {(leads ?? []).map((lead: LeadOverview) => (
              <tr key={lead.uid} className="border-t border-gray-100">
                <td className="px-4 py-3 font-semibold">{lead.name || lead.uid}</td>
                <td className="px-4 py-3">{lead.phone}</td>
                <td className="px-4 py-3 text-gray-600">
                  {lead.source || "—"}
                  {lead.track ? ` · ${lead.track}` : ""}
                </td>
                <td className="px-4 py-3">
                  <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${STAGE_STYLE[lead.stage]}`}>
                    {STAGE_LABEL[lead.stage]}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-500">
                  {lead.last_message_at ? new Date(lead.last_message_at).toLocaleString() : "—"}
                </td>
                <td className="px-4 py-3">{lead.assigned_agent_name || "—"}</td>
                <td className="px-4 py-3">
                  <Link href={`/leads/${lead.uid}`} className="text-[var(--accent)] font-semibold">
                    Open profile
                  </Link>
                </td>
              </tr>
            ))}
            {(leads ?? []).length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-gray-400">
                  No leads match this filter yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
