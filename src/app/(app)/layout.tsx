import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/AppShell";

export default async function AppGroupLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: agentRows } = await supabase.rpc("crm_whoami");
  const agent = agentRows?.[0];

  return (
    <AppShell agentName={agent?.name ?? user.email ?? "Agent"} agentRole={agent?.role ?? "agent"}>
      {children}
    </AppShell>
  );
}
