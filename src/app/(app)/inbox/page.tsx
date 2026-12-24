import { requireRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { loadToday } from "@/lib/todayLoad";
import { InboxView, type TeamMember } from "@/components/InboxView";

export const maxDuration = 60;

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ uid?: string; today?: string }> }) {
  const { uid, today } = await searchParams;
  const session = await requireRole(ACCESS.inbox);

  const supabase = await createClient();
  const [{ data: leads }, { data: agents }, plan] = await Promise.all([
    supabase.rpc("crm_list_leads"),
    session.isManager ? supabase.rpc("crm_list_agents") : Promise.resolve({ data: [] }),
    // Opened from "شغلي النهارده": the day's tasks stay pinned above the other chats.
    today ? loadToday(supabase, session).catch(() => null) : null,
  ]);
  const tasks = plan?.groups.find((g) => !session.isManager || g.id === today) ?? null;
  const team: TeamMember[] = (agents ?? [])
    .filter((a: TeamMember) => a.role !== "marketing_manager")
    .map((a: TeamMember) => ({ user_id: a.user_id, name: a.name, role: a.role }));

  return <InboxView leads={leads ?? []} isOwner={session.isManager} canAssignOwner={session.role === "owner"} agentName={session.name} team={team} initialUid={uid} tasks={tasks} />;
}
