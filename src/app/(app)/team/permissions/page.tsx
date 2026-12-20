import { requireOwner } from "@/lib/auth";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { ROLE_LABEL, type Agent, type Role } from "@/lib/types";
import { PARTNERS, canSee, partnerAccessRows } from "@/lib/partners";
import { emailToLoginId } from "@/lib/loginId";
import { TeamTabs } from "@/components/TeamTabs";
import { PartnerAccessGrid, PartnerLoginActions, PartnerLoginForm } from "@/components/PartnerPermissions";

// Team → Permissions: who on the team sees each partner company's section (its inbox and
// report), and logins for the partner companies themselves.
export default async function PermissionsPage() {
  await requireOwner();
  const supabase = await createClient();
  const [{ data: agents }, rows, { data: partnerUsers }] = await Promise.all([
    supabase.rpc("crm_list_agents"),
    partnerAccessRows(),
    createServiceClient().schema("wa_bot").from("partner_users").select("user_id,partner_slug,name,email,created_at").order("created_at"),
  ]);
  const members = ((agents ?? []) as Agent[]).map((a) => ({
    user_id: a.user_id,
    name: a.name,
    role: a.role,
    roleLabel: ROLE_LABEL[a.role as Role] ?? a.role,
  }));
  const initial: Record<string, boolean> = {};
  for (const m of members) for (const p of PARTNERS) initial[`${m.user_id}:${p.slug}`] = canSee(m.role, m.user_id, p.slug, rows);
  const partners = PARTNERS.map((p) => ({ slug: p.slug, name: p.name, short: p.short }));
  const logins = (partnerUsers ?? []) as { user_id: string; partner_slug: string; name: string; email: string; created_at: string }[];

  return (
    <div className="p-5 md:p-8 flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-bold text-[var(--navy)]">Team</h1>
        <p className="text-sm text-gray-500 mt-0.5">Who can see what, per person and per partner company.</p>
      </div>
      <TeamTabs active="permissions" />

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-bold text-[var(--navy)]">Partner sections for the team</h2>
        <p className="text-sm text-gray-500">
          Switched on = the person gets the partner&apos;s Inbox tab (only that partner&apos;s customers) and its numbers in
          Partners. Sales agents still only chat with customers assigned to them. Default: managers on, sales agents off.
        </p>
        <PartnerAccessGrid members={members} partners={partners} initial={initial} />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-bold text-[var(--navy)]">Partner company logins</h2>
        <p className="text-sm text-gray-500">
          A partner login opens only that partner&apos;s dashboard: how many registered, replied, are interested and
          enrolled, by course and status. No customer names, phone numbers or chats, and nothing from other partners.
        </p>
        <PartnerLoginForm partners={partners} />
        <div className="bg-white rounded-2xl overflow-x-auto">
          <table className="w-full text-sm min-w-[560px]">
            <thead>
              <tr className="bg-gray-50 text-left text-gray-500">
                {["Partner", "Name", "Login ID", "Created", ""].map((h) => (
                  <th key={h} className="px-4 py-3 font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {logins.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-4 text-gray-500">No partner logins yet.</td>
                </tr>
              ) : (
                logins.map((u) => (
                  <tr key={u.user_id} className="border-t border-gray-100">
                    <td className="px-4 py-3">{PARTNERS.find((p) => p.slug === u.partner_slug)?.name ?? u.partner_slug}</td>
                    <td className="px-4 py-3 font-semibold">{u.name}</td>
                    <td className="px-4 py-3 text-gray-600" dir="ltr">{emailToLoginId(u.email)}</td>
                    <td className="px-4 py-3 text-gray-500">{new Date(u.created_at).toLocaleDateString("en-GB")}</td>
                    <td className="px-4 py-3"><PartnerLoginActions userId={u.user_id} name={u.name} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
