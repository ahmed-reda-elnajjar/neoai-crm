import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";

export default async function AppGroupLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  // Sales agents get the same shell with only Inbox + Pipeline (their own customers).
  return (
    <AppShell agentName={session.name} isOwner={session.isOwner}>
      {children}
    </AppShell>
  );
}
