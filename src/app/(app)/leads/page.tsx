import { requireRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { LeadsTable, STAGE_LABEL } from "@/components/LeadsTable";
import type { LeadOverview } from "@/lib/types";

type Member = { user_id: string; name: string; role: string };

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; stage?: string; agent?: string; partner?: string }>;
}) {
  const { q, stage, agent, partner } = await searchParams;
  const session = await requireRole(ACCESS.leads);

  const supabase = await createClient();
  const [{ data: rows }, { data: agents }, { data: partnerRows }, { data: partnerList }] = await Promise.all([
    supabase.rpc("crm_list_leads", { p_stage: stage || null, p_search: q || null }),
    supabase.rpc("crm_list_agents"),
    // Partner companies (Smart Thinkerz, …). Empty until the partners migration runs.
    supabase.rpc("crm_lead_partners"),
    supabase.rpc("crm_list_partners"),
  ]);
  const partnerOf = new Map<string, { slug: string; name: string }>(
    ((partnerRows ?? []) as { uid: string; partner_slug: string; partner_name: string }[]).map((r) => [
      r.uid,
      { slug: r.partner_slug, name: r.partner_name },
    ]),
  );
  const partners = (partnerList ?? []) as { slug: string; name: string; access_key: string | null; active: boolean }[];
  const team: Member[] = (agents ?? [])
    .filter((a: Member) => a.role !== "marketing_manager")
    .map((a: Member) => ({ user_id: a.user_id, name: a.name, role: a.role }));
  const leads: LeadOverview[] = (rows ?? [])
    .filter((l: LeadOverview) =>
      !agent ? true : agent === "none" ? !l.assigned_agent : l.assigned_agent === agent,
    )
    .filter((l: LeadOverview) =>
      !partner ? true : partner === "neoai" ? !partnerOf.has(l.uid) : partnerOf.get(l.uid)?.slug === partner,
    )
    // The Source column shows the partner company for leads that came through one.
    .map((l: LeadOverview) => (partnerOf.has(l.uid) ? { ...l, source: `🤝 ${partnerOf.get(l.uid)!.name}` } : l));

  return (
    <div className="p-5 md:p-8 flex flex-col gap-5">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-xl font-bold text-[var(--navy)]">Leads</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {leads.length} shown · tick customers to hand them to a teammate
          </p>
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
        <select name="agent" defaultValue={agent ?? ""} className="px-3 py-2.5 border border-gray-200 rounded-lg text-sm">
          <option value="">All agents</option>
          <option value="none">Unassigned</option>
          {team.map((t) => (
            <option key={t.user_id} value={t.user_id}>
              {t.name}
            </option>
          ))}
        </select>
        {partners.length > 0 && (
          <select name="partner" defaultValue={partner ?? ""} className="px-3 py-2.5 border border-gray-200 rounded-lg text-sm">
            <option value="">All sources</option>
            <option value="neoai">NeoAI only</option>
            {partners.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <button className="bg-[var(--navy)] text-white text-sm font-semibold rounded-lg px-4 py-2.5">
          Filter
        </button>
      </form>

      {partners.length > 0 && (
        <details className="bg-white rounded-2xl p-3.5 text-sm">
          <summary className="cursor-pointer font-semibold text-[var(--navy)]">
            Partner companies ({partners.length})
          </summary>
          <div className="mt-3 flex flex-col gap-3">
            {partners.map((p) => {
              const count = [...partnerOf.values()].filter((x) => x.slug === p.slug).length;
              return (
                <div key={p.slug} className="border border-gray-100 rounded-xl p-3 flex flex-col gap-1">
                  <div className="font-semibold">
                    {p.name} <span className="text-gray-400 font-normal">· {count} leads</span>
                  </div>
                  <div className="text-gray-600" dir="ltr">
                    Registration link: <code>https://neoai.us.com/courses/&lt;course&gt;?ref={p.slug}</code>
                  </div>
                  {p.access_key && (
                    <div className="text-gray-600" dir="ltr">
                      Their report page (send to them only):{" "}
                      <a className="text-[var(--accent-text)] underline" href={`/partner/${p.access_key}`} target="_blank">
                        /partner/{p.access_key}
                      </a>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </details>
      )}

      <LeadsTable leads={leads} team={team} canDelete={session.role === "owner"} canAssignOwner={session.role === "owner"} />
    </div>
  );
}
