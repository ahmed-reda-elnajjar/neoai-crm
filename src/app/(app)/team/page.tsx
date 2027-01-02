import { requireOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { withoutPastEvents } from "@/lib/pastEvents";
import { allRows } from "@/lib/todayData";
import type { LeadOverview } from "@/lib/types";
import { InviteForm } from "@/components/InviteForm";
import { ResetPasswordButton } from "@/components/ResetPasswordButton";
import { RemoveMemberButton } from "@/components/RemoveMemberButton";
import { RoleSelect } from "@/components/RoleSelect";
import { emailToLoginId } from "@/lib/loginId";
import { DistributeButton } from "@/components/DistributeButton";
import { AssignmentSettings } from "@/components/AssignmentSettings";
import { LateRule } from "@/components/LateRule";
import Link from "next/link";
import { TeamTabs } from "@/components/TeamTabs";
import { ROLE_LABEL, type Agent } from "@/lib/types";

const ROLE_STYLE: Record<string, string> = {
  owner: "bg-[var(--accent-soft)] text-[var(--accent)]",
  sales_manager: "bg-blue-50 text-blue-700",
  marketing_manager: "bg-purple-50 text-purple-700",
  agent: "bg-gray-100 text-gray-700",
};

type Load = { user_id: string; total: number; open: number; unread: number };

export default async function TeamPage() {
  await requireOwner();

  const supabase = await createClient();
  const [{ data: agents }, { data: load }, allLeads] = await Promise.all([
    supabase.rpc("crm_list_agents"),
    supabase.rpc("crm_agent_load"),
    allRows<LeadOverview>((a, b) => supabase.rpc("crm_list_leads").range(a, b)),
  ]);
  const [{ data: assignment }, { data: lateRule }] = await Promise.all([
    supabase.rpc("crm_get_assignment"),
    supabase.rpc("crm_late_rule"),
  ]);
  // People from a free event that is over don't count as open work (the total still has them).
  const work = withoutPastEvents(allLeads);
  const unassigned = work.filter((l) => !l.assigned_agent).length;
  const openOf = (id: string) => work.filter((l) => l.assigned_agent === id && l.stage !== "confirmed" && l.stage !== "lost").length;
  const loadOf = (id: string) => (load ?? []).find((l: Load) => l.user_id === id);
  const salesCount = (agents ?? []).filter((a: Agent) => a.role === "agent").length;

  return (
    <div className="p-5 md:p-8 flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-bold text-[var(--navy)]">Team</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Every member has their own private login — no more sharing one inbox key
        </p>
      </div>
      <TeamTabs active="members" />

      <InviteForm canInvite />

      <AssignmentSettings
        mode={assignment?.mode ?? "manual"}
        routes={assignment?.routes ?? []}
        courses={assignment?.courses ?? []}
        team={(agents ?? []).map((a: Agent) => ({ user_id: a.user_id, name: a.name, role: a.role }))}
      />
      {lateRule && <LateRule rule={lateRule} />}

      <div className="bg-white rounded-2xl p-4 md:p-5 flex items-center justify-between gap-4 flex-wrap">
        <div>
          <div className="font-semibold text-[#111B21]">
            {unassigned} customers not assigned to anyone
          </div>
          <div className="text-sm text-gray-500 mt-0.5">
            Each sales agent only sees the customers assigned to them. You see everyone.
          </div>
        </div>
        <DistributeButton unassigned={unassigned} agents={salesCount} />
      </div>

      <div className="bg-white rounded-2xl overflow-hidden overflow-x-auto">
        <table className="w-full text-sm border-collapse min-w-[760px]">
          <thead>
            <tr className="bg-gray-50 text-left text-gray-500">
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Login ID</th>
              <th className="px-4 py-3 font-semibold">Role</th>
              <th className="px-4 py-3 font-semibold">Customers</th>
              <th className="px-4 py-3 font-semibold">Joined</th>
              <th className="px-4 py-3 font-semibold"></th>
            </tr>
          </thead>
          <tbody>
            {(agents ?? []).map((a: Agent) => (
              <tr key={a.user_id} className="border-t border-gray-100">
                <td className="px-4 py-3 font-semibold flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[var(--navy)] to-[var(--accent)] text-white text-[11px] font-bold flex items-center justify-center">
                    {a.name?.[0]?.toUpperCase()}
                  </span>
                  {a.name}
                </td>
                <td className="px-4 py-3 text-gray-600">{emailToLoginId(a.email)}</td>
                <td className="px-4 py-3">
                  {a.role === "owner" ? (
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        ROLE_STYLE[a.role] ?? "bg-gray-100 text-gray-700"
                      }`}
                    >
                      {ROLE_LABEL[a.role] ?? a.role}
                    </span>
                  ) : (
                    <RoleSelect userId={a.user_id} name={a.name} role={a.role} />
                  )}
                </td>
                <td className="px-4 py-3">
                  <Link href={`/leads?agent=${a.user_id}`} className="font-semibold text-[var(--accent-text)] hover:underline">
                    {openOf(a.user_id)} open
                  </Link>
                  <span className="text-gray-400"> · {Number(loadOf(a.user_id)?.total ?? 0)} total</span>
                  {Number(loadOf(a.user_id)?.unread ?? 0) > 0 && (
                    <span className="ms-2 text-[11px] font-bold text-white bg-[var(--accent)] rounded-full px-1.5 py-0.5">
                      {Number(loadOf(a.user_id)?.unread)} unread
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-gray-500">{new Date(a.created_at).toLocaleDateString()}</td>
                <td className="px-4 py-3">
                  <div className="flex items-start gap-4 flex-wrap">
                    <ResetPasswordButton userId={a.user_id} name={a.name} />
                    {a.role !== "owner" && (
                      <RemoveMemberButton
                        userId={a.user_id}
                        name={a.name}
                        customers={Number(loadOf(a.user_id)?.total ?? 0)}
                        others={(agents ?? [])
                          .filter((o: Agent) => o.user_id !== a.user_id && o.role !== "marketing_manager")
                          .map((o: Agent) => ({ user_id: o.user_id, name: o.name }))}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
