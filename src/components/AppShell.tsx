"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: "grid" },
  { href: "/insights", label: "AI Insights", icon: "spark" },
  { href: "/inbox", label: "Sales Inbox", icon: "chat" },
  { href: "/leads", label: "Leads", icon: "users" },
  { href: "/pipeline", label: "Pipeline", icon: "bars" },
  { href: "/team", label: "Team", icon: "team" },
];

function Icon({ name, active }: { name: string; active: boolean }) {
  const stroke = active ? "white" : "currentColor";
  const strokeWidth = 1.7;
  switch (name) {
    case "grid":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <rect x="3" y="3" width="8" height="8" rx="1.5" stroke={stroke} strokeWidth={strokeWidth} />
          <rect x="13" y="3" width="8" height="5" rx="1.5" stroke={stroke} strokeWidth={strokeWidth} />
          <rect x="13" y="10" width="8" height="11" rx="1.5" stroke={stroke} strokeWidth={strokeWidth} />
          <rect x="3" y="13" width="8" height="8" rx="1.5" stroke={stroke} strokeWidth={strokeWidth} />
        </svg>
      );
    case "spark":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path d="M12 3l1.8 4.3L18 9l-4.2 1.7L12 15l-1.8-4.3L6 9l4.2-1.7L12 3z" stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
        </svg>
      );
    case "chat":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" stroke={stroke} strokeWidth={strokeWidth} />
        </svg>
      );
    case "users":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <circle cx="9" cy="7" r="3.2" stroke={stroke} strokeWidth={strokeWidth} />
          <path d="M2.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5" stroke={stroke} strokeWidth={strokeWidth} />
        </svg>
      );
    case "bars":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path d="M3 5h18M3 12h12M3 19h6" stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" />
        </svg>
      );
    case "team":
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <circle cx="8" cy="8" r="3" stroke={stroke} strokeWidth={strokeWidth} />
          <circle cx="17" cy="9" r="2.4" stroke={stroke} strokeWidth={strokeWidth} />
        </svg>
      );
    default:
      return null;
  }
}

export function AppShell({
  children,
  agentName,
  agentRole,
}: {
  children: React.ReactNode;
  agentName: string;
  agentRole: string;
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const initial = agentName?.[0]?.toUpperCase() ?? "?";

  return (
    <div className="flex min-h-screen w-full bg-[var(--background)]">
      {/* Desktop sidebar */}
      <nav className="hidden md:flex w-60 shrink-0 flex-col bg-[var(--navy)] text-white py-6">
        <div className="px-6 pb-6 flex items-center gap-2.5">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
            <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" stroke="white" strokeWidth="1.4" strokeLinejoin="round" />
            <circle cx="12" cy="12" r="3.2" fill="white" />
          </svg>
          <div>
            <div className="font-bold text-sm">NeoAI CRM</div>
            <div className="text-[11px] opacity-60">SeO · Sales</div>
          </div>
        </div>

        {NAV.map((item) => {
          const active = pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-6 py-3 text-sm transition-colors ${
                active ? "bg-white/10 font-semibold border-l-4 border-[var(--accent)]" : "text-white/80 border-l-4 border-transparent hover:bg-white/5"
              }`}
            >
              <Icon name={item.icon} active={!!active} />
              {item.label}
            </Link>
          );
        })}

        <div className="mt-auto px-6 pt-4 border-t border-white/10 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[var(--navy)] to-[var(--accent)] flex items-center justify-center text-[13px] font-bold">
            {initial}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[13px] font-semibold truncate">{agentName}</div>
            <div className="text-[11px] opacity-60 capitalize">{agentRole === "owner" ? "Account Owner" : "Sales Agent"}</div>
          </div>
          <button
            onClick={signOut}
            title="Sign out"
            className="text-white/50 hover:text-white text-xs"
          >
            Sign out
          </button>
        </div>
      </nav>

      {/* Mobile top bar */}
      <div className="md:hidden fixed top-0 inset-x-0 z-20 bg-[var(--navy)] text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" stroke="white" strokeWidth="1.4" strokeLinejoin="round" />
            <circle cx="12" cy="12" r="3.2" fill="white" />
          </svg>
          <span className="font-bold text-sm">NeoAI CRM</span>
        </div>
        <button
          onClick={signOut}
          className="w-8 h-8 rounded-full bg-gradient-to-br from-[var(--accent)] to-[#8b9dff] flex items-center justify-center text-xs font-bold"
        >
          {initial}
        </button>
      </div>

      <main className="flex-1 min-w-0 pt-14 pb-16 md:pt-0 md:pb-0 overflow-x-hidden">{children}</main>

      {/* Mobile bottom nav */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-[#e2e5ec] flex px-1.5 pt-2 pb-2.5">
        {NAV.map((item) => {
          const active = pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex-1 flex flex-col items-center gap-0.5 text-[9.5px] ${
                active ? "text-[var(--accent)]" : "text-[#9aa0ab]"
              }`}
            >
              <Icon name={item.icon} active={false} />
              {item.label === "Sales Inbox" ? "Inbox" : item.label === "AI Insights" ? "Insights" : item.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
