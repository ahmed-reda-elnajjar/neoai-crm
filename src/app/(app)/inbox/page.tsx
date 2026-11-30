import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { InboxView } from "@/components/InboxView";

export default async function InboxPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const supabase = await createClient();
  const { data: leads } = await supabase.rpc("crm_list_leads");

  return <InboxView leads={leads ?? []} isOwner={session.isOwner} agentName={session.name} />;
}
