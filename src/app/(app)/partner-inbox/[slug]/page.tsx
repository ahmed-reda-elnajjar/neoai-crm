import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { homeFor } from "@/lib/types";
import { InboxView, type TeamMember } from "@/components/InboxView";
import { partnerBySlug, partnerLeads, partnersFor } from "@/lib/partners";

// A partner's own inbox (e.g. SmarThinkerz): only customers who registered through that
// partner's link or co-branded page. Same chat tools as the Sales Inbox; who sees it is set
// per person in Team → Permissions.
export default async function PartnerInboxPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ uid?: string }>;
}) {
  const [{ slug }, { uid }] = await Promise.all([params, searchParams]);
  const partner = partnerBySlug(slug);
  if (!partner) notFound();
  const session = await getSession();
  if (!session) redirect("/login");
  const allowed = await partnersFor(session.role, session.userId);
  if (!allowed.some((p) => p.slug === slug)) redirect(homeFor(session.role));

  const supabase = await createClient();
  const [{ data: leads }, { data: agents }, mine] = await Promise.all([
    supabase.rpc("crm_list_leads"),
    session.isManager ? supabase.rpc("crm_list_agents") : Promise.resolve({ data: [] }),
    partnerLeads().catch(() => []),
  ]);
  const uids = mine.filter((l) => l.partner_slug === slug).map((l) => l.uid);
  const set = new Set(uids);
  const team: TeamMember[] = (agents ?? [])
    .filter((a: TeamMember) => a.role !== "marketing_manager")
    .map((a: TeamMember) => ({ user_id: a.user_id, name: a.name, role: a.role }));

  return (
    <InboxView
      key={slug}
      leads={(leads ?? []).filter((l: { uid: string }) => set.has(l.uid))}
      isOwner={session.isManager}
      canAssignOwner={session.role === "owner"}
      agentName={session.name}
      team={team}
      initialUid={uid}
      partner={{ slug, name: partner.name, logo: partner.logo, uids }}
    />
  );
}
