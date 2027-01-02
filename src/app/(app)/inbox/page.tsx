import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { splitPastEvents } from "@/lib/pastEvents";
import type { LeadOverview } from "@/lib/types";
import { InboxView, type TeamMember } from "@/components/InboxView";
import { partnerUidMap, partnersFor } from "@/lib/partners";

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ uid?: string }> }) {
  const { uid } = await searchParams;
  const session = await requireRole(ACCESS.inbox);

  const supabase = await createClient();
  const [{ data: leads }, { data: agents }, partnerOf] = await Promise.all([
    supabase.rpc("crm_list_leads"),
    session.isManager ? supabase.rpc("crm_list_agents") : Promise.resolve({ data: [] }),
    partnerUidMap().catch(() => new Map<string, string>()),
  ]);

  // Partner customers (e.g. SmarThinkerz) live in their partner's inbox, not here.
  // A link to one of them opens that inbox for people who can see it; for anyone else
  // the linked customer stays in this list, so links from Today or Follow-up still work.
  const linked = uid ? partnerOf.get(uid) : undefined;
  if (uid && linked) {
    const allowed = await partnersFor(session.role, session.userId);
    if (allowed.some((p) => p.slug === linked)) redirect(`/partner-inbox/${linked}?uid=${encodeURIComponent(uid)}`);
  }
  const hide = [...partnerOf.keys()].filter((id) => id !== uid);
  const past = splitPastEvents((leads ?? []) as LeadOverview[]).past.map((l) => l.uid);
  const hidden = new Set([...hide, ...past.filter((id) => id !== uid)]);

  const team: TeamMember[] = (agents ?? [])
    .filter((a: TeamMember) => a.role !== "marketing_manager")
    .map((a: TeamMember) => ({ user_id: a.user_id, name: a.name, role: a.role }));

  return (
    <InboxView
      leads={(leads ?? []).filter((l: { uid: string }) => !hidden.has(l.uid))}
      isOwner={session.isManager}
      canAssignOwner={session.role === "owner"}
      agentName={session.name}
      team={team}
      initialUid={uid}
      hideUids={hide}
    />
  );
}
