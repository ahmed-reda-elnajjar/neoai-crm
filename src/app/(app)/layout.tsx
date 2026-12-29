import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { CallReminders } from "@/components/CallReminders";
import { AppShell } from "@/components/AppShell";
import { partnersFor } from "@/lib/partners";
import { ACCESS, type Role } from "@/lib/types";

export default async function AppGroupLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }
  // Partner company logins only ever see their own report.
  if (session.role === "partner") {
    redirect("/portal");
  }

  // One extra tab per partner company this person may follow (Team → Permissions).
  const partnerTabs = (await partnersFor(session.role, session.userId).catch(() => [])).map((p) => ({
    href: `/partner-inbox/${p.slug}`,
    label: p.short,
  }));

  // Sales agents get the same shell with only Inbox + Pipeline (their own customers).
  return (
    <AppShell agentName={session.name} role={session.role} partnerTabs={partnerTabs} userId={session.userId}>
      {children}
      {session.userId && (ACCESS.today as Role[]).includes(session.role) && <CallReminders userId={session.userId} />}
    </AppShell>
  );
}
