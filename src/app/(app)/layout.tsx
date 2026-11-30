import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";

export default async function AppGroupLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  // Sales agents only have the inbox, so they get no sidebar or bottom nav.
  if (!session.isOwner) {
    return <main className="min-h-screen w-full bg-[var(--background)] overflow-x-hidden">{children}</main>;
  }

  return <AppShell agentName={session.name}>{children}</AppShell>;
}
