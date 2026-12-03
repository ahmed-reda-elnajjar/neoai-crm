import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { InboxView, type TeamMember } from "@/components/InboxView";

export default async function InboxPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const supabase = await createClient();
  const [{ data: leads }, { data: agents }] = await Promise.all([
    supabase.rpc("crm_list_leads"),
    session.isOwner ? supabase.rpc("crm_list_agents") : Promise.resolve({ data: [] }),
  ]);
  const team: TeamMember[] = (agents ?? []).map((a: TeamMember) => ({ user_id: a.user_id, name: a.name, role: a.role }));

  return <InboxView leads={leads ?? []} isOwner={session.isOwner} agentName={session.name} team={team} />;
}
