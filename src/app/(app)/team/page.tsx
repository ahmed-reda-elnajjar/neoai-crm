import { requireOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { InviteForm } from "@/components/InviteForm";
import { ResetPasswordButton } from "@/components/ResetPasswordButton";
import { emailToLoginId } from "@/lib/loginId";
import type { Agent } from "@/lib/types";

export default async function TeamPage() {
  await requireOwner();

  const supabase = await createClient();
  const { data: agents } = await supabase.rpc("crm_list_agents");

  return (
    <div className="p-5 md:p-8 flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-bold text-[var(--navy)]">Team</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Every member has their own private login — no more sharing one inbox key
        </p>
      </div>

      <InviteForm canInvite />

      <div className="bg-white rounded-2xl overflow-hidden">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-gray-50 text-left text-gray-500">
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Login ID</th>
              <th className="px-4 py-3 font-semibold">Role</th>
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
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                      a.role === "owner" ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {a.role === "owner" ? "Account Owner" : "Sales Agent"}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-500">{new Date(a.created_at).toLocaleDateString()}</td>
                <td className="px-4 py-3">
                  <ResetPasswordButton userId={a.user_id} name={a.name} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
