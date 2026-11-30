import { createClient } from "@/lib/supabase/server";
import { InboxView } from "@/components/InboxView";

export default async function InboxPage() {
  const supabase = await createClient();
  const { data: leads } = await supabase.rpc("crm_list_leads");

  return <InboxView leads={leads ?? []} />;
}
