"use client";

import Link from "next/link";
import { ACCESS, type Role } from "@/lib/types";
import { usePathname } from "next/navigation";
import { useSignOut } from "@/lib/useSignOut";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: "grid", access: ACCESS.dashboard },
  { href: "/daily", label: "تقرير يومي", icon: "calendar", access: ACCESS.daily },
  { href: "/insights", label: "AI Insights", icon: "spark", access: ACCESS.insights },
  { href: "/inbox", label: "Sales Inbox", icon: "chat", access: ACCESS.inbox },
  { href: "/followup", label: "متابعاتي", icon: "bell", access: ACCESS.followup },
  { href: "/leads", label: "Leads", icon: "users", access: ACCESS.leads },
  { href: "/pipeline", label: "Pipeline", icon: "bars", access: ACCESS.pipeline },
  { href: "/team", label: "Team", icon: "team", access: ACCESS.team },
];

function Icon({ name, size = 18 }: { name: string; active?: boolean; size?: number }) {
  const stroke = "currentColor";
  const strokeWidth = 1.8;
  switch (name) {
    case "grid":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3" y="3" width="8" height="8" rx="1.5" stroke={stroke} strokeWidth={strokeWidth} />
          <rect x="13" y="3" width="8" height="5" rx="1.5" stroke={stroke} strokeWidth={strokeWidth} />
          <rect x="13" y="10" width="8" height="11" rx="1.5" stroke={stroke} strokeWidth={strokeWidth} />
          <rect x="3" y="13" width="8" height="8" rx="1.5" stroke={stroke} strokeWidth={strokeWidth} />
        </svg>
      );
    case "spark":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3l1.8 4.3L18 9l-4.2 1.7L12 15l-1.8-4.3L6 9l4.2-1.7L12 3z" stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
        </svg>
      );
    case "chat":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" stroke={stroke} strokeWidth={strokeWidth} />
        </svg>
      );
    case "users":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="9" cy="7" r="3.2" stroke={stroke} strokeWidth={strokeWidth} />
          <path d="M2.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5" stroke={stroke} strokeWidth={strokeWidth} />
        </svg>
      );
    case "bars":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M3 5h18M3 12h12M3 19h6" stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" />
        </svg>
      );
    case "calendar":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3.5" y="5" width="17" height="15.5" rx="2" stroke={stroke} strokeWidth={strokeWidth} />
          <path d="M3.5 10h17M8 3v4M16 3v4" stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" />
        </svg>
      );
    case "bell":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9z" stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
          <path d="M10 19a2 2 0 0 0 4 0" stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" />
        </svg>
      );
    case "team":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="3" stroke={stroke} strokeWidth={strokeWidth} />
          <circle cx="17" cy="9" r="2.4" stroke={stroke} strokeWidth={strokeWidth} />
          <path d="M2.5 20c1-3.5 3.2-5 5.5-5s4.5 1.5 5.5 5M15 15c2.8 0 4.8 1.3 6 4" stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" />
        </svg>
      );
    default:
      return null;
  }
}

export function AppShell({
  children,
  agentName,
  role = "owner",
}: {
  children: React.ReactNode;
  agentName: string;
  role?: Role;
}) {
  const nav = NAV.filter((n) => (n.access as readonly Role[]).includes(role));
  const pathname = usePathname();
  const signOut = useSignOut();

  const initial = agentName?.[0]?.toUpperCase() ?? "?";

  return (
    <div className="flex min-h-screen w-full bg-[var(--background)]">
      {/* Desktop icon rail (WhatsApp Business teal, glass) */}
      <nav
        aria-label="Main"
        className="hidden md:flex sticky top-4 self-start ms-4 my-4 h-[calc(100vh-2rem)] w-[76px] shrink-0 flex-col items-center gap-2 py-4 rounded-[26px] bg-[var(--navy)]/95 backdrop-blur-xl text-white shadow-[0_10px_40px_rgba(7,94,84,.25)]"
      >
        <Link href="/inbox" aria-label="NeoAI CRM" title="NeoAI CRM" className="w-11 h-11 mb-3 rounded-2xl bg-[var(--accent)] flex items-center justify-center">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.4 8.4 0 1 1 21 11.5z" />
          </svg>
        </Link>

        {nav.map((item) => {
          const active = pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.label}
              title={item.label}
              aria-current={active ? "page" : undefined}
              className={`group relative w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${
                active ? "bg-white/[0.16] text-white" : "text-white/65 hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              <Icon name={item.icon} active={!!active} size={22} />
              <span className="pointer-events-none absolute left-[60px] z-30 whitespace-nowrap rounded-lg bg-[#111B21] px-2.5 py-1 text-[12px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                {item.label}
              </span>
            </Link>
          );
        })}

        <div className="mt-auto flex flex-col items-center gap-2">
          <Link
            href="/account"
            title={`${agentName} · Account`}
            aria-label="Account and password"
            className="w-10 h-10 rounded-full bg-[var(--accent)] flex items-center justify-center text-[14px] font-bold"
          >
            {initial}
          </Link>
          <button onClick={signOut} title="Sign out" aria-label="Sign out" className="w-10 h-10 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08]">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
          </button>
        </div>
      </nav>

      {/* Mobile top bar */}
      <div className="md:hidden fixed top-0 inset-x-0 z-20 h-14 bg-[var(--navy)] text-white px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-[var(--accent)] flex items-center justify-center">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.4 8.4 0 1 1 21 11.5z" />
            </svg>
          </span>
          <span className="font-semibold text-[16px]">NeoAI CRM</span>
        </div>
        <button
          onClick={signOut}
          title="Sign out"
          aria-label={`${agentName} · Sign out`}
          className="w-9 h-9 rounded-full bg-[var(--accent)] flex items-center justify-center text-sm font-bold"
        >
          {initial}
        </button>
      </div>

      <main className="flex-1 min-w-0 pt-14 pb-16 md:pt-0 md:pb-0 overflow-x-hidden">{children}</main>

      {/* Mobile bottom nav */}
      <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-20 h-16 bg-white/85 backdrop-blur-xl border-t border-black/[0.06] flex px-1.5 pt-2 pb-2.5">
        {nav.map((item) => {
          const active = pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex-1 flex flex-col items-center gap-0.5 text-[10px] font-medium ${
                active ? "text-[var(--accent-text)]" : "text-[#667781]"
              }`}
            >
              <span className={`h-7 w-12 rounded-full flex items-center justify-center ${active ? "bg-[var(--accent-soft)]" : ""}`}>
                <Icon name={item.icon} size={20} />
              </span>
              {item.label === "Sales Inbox" ? "Inbox" : item.label === "AI Insights" ? "Insights" : item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
