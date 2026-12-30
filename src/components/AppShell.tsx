"use client";

import Link from "next/link";
import { ACCESS, type Role } from "@/lib/types";
import { usePathname } from "next/navigation";
import { useSignOut } from "@/lib/useSignOut";
import { LateLeads } from "@/components/LateLeads";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: "grid", access: ACCESS.dashboard },
  { href: "/today", label: "شغلي النهارده", icon: "phone", access: ACCESS.today },
  { href: "/sessions", label: "المحاضرات", icon: "calendar", access: ACCESS.sessions },
  { href: "/insights", label: "AI Insights", icon: "spark", access: ACCESS.insights },
  { href: "/inbox", label: "Sales Inbox", icon: "chat", access: ACCESS.inbox },
  { href: "/leads", label: "Leads", icon: "users", access: ACCESS.leads },
  { href: "/partners", label: "Partners", icon: "handshake", access: ACCESS.partners },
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
    case "phone":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 3.5h3.2l1.6 4.3-2.2 1.6a12 12 0 0 0 5 5l1.6-2.2 4.3 1.6V17a2.5 2.5 0 0 1-2.7 2.5A15.5 15.5 0 0 1 2.5 6.2 2.5 2.5 0 0 1 5 3.5z" stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
          <path d="M14.5 5.5l2 2 4-4" stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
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
    case "partnerchat":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" stroke={stroke} strokeWidth={strokeWidth} />
          <path d="M8 10.5l2.2-2 2 1.2 1.6-1.2 2.2 1.8M10.2 12l1.6 1.4c.4.4 1 .4 1.4 0l2-1.9" stroke={stroke} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "handshake":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M2 11l4-4 4 2 3-2 4 1 5 3" stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M6 13l4 4c.8.8 2 .8 2.8 0L18 12M10 13l3 3M13 11l3 3" stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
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
  partnerTabs = [],
  userId,
}: {
  children: React.ReactNode;
  agentName: string;
  role?: Role;
  partnerTabs?: { href: string; label: string }[];
  userId?: string;
}) {
  // Partner inboxes (e.g. SmarThinkerz) sit right after the Sales Inbox. The Partners report
  // tab shows only for people who can see at least one partner.
  const base = NAV.filter((n) => (n.access as readonly Role[]).includes(role)).filter(
    (n) => n.href !== "/partners" || partnerTabs.length > 0,
  );
  const extra = partnerTabs.map((t) => ({ href: t.href, label: `${t.label} Inbox`, icon: "partnerchat", access: [] as Role[] }));
  const at = base.findIndex((n) => n.href === "/inbox");
  const nav = at >= 0 ? [...base.slice(0, at + 1), ...extra, ...base.slice(at + 1)] : [...extra, ...base];
  const pathname = usePathname();
  const signOut = useSignOut();

  const initial = agentName?.[0]?.toUpperCase() ?? "?";

  return (
    <div className="flex min-h-screen w-full bg-[var(--background)]">
      {/* Desktop icon rail (WhatsApp Business teal, glass) */}
      <nav
        aria-label="Main"
        className="hidden md:flex sticky top-4 self-start ms-4 my-4 h-[calc(100vh-2rem)] w-[76px] shrink-0 flex-col items-center gap-2 py-4 rounded-[26px] bg-[var(--navy)]/95 backdrop-blur-xl text-white shadow-[0_10px_40px_rgba(11,20,51,.3)]"
      >
        <Link href="/inbox" aria-label="NeoAI CRM" title="NeoAI CRM" className="w-12 h-12 mb-3 rounded-2xl bg-white/[0.06] flex items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/neoai-n.png" alt="NeoAI" className="h-8 w-auto" />
        </Link>

        {nav.map((item) => {
          const active = pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={role === "agent" && item.href === "/dashboard" ? "تقاريري" : item.label}
              title={role === "agent" && item.href === "/dashboard" ? "تقاريري" : item.label}
              aria-current={active ? "page" : undefined}
              className={`group relative w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${
                active ? "bg-white/[0.16] text-white" : "text-white/65 hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              <Icon name={item.icon} active={!!active} size={22} />
              <span className="pointer-events-none absolute left-[60px] z-30 whitespace-nowrap rounded-lg bg-[#111B21] px-2.5 py-1 text-[12px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                {role === "agent" && item.href === "/dashboard" ? "تقاريري" : item.label}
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
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/neoai-logo-white.png" alt="NeoAI" className="h-8 w-auto" />
          <span className="text-[11px] font-bold tracking-[0.18em] text-[var(--accent)] border border-[var(--accent)]/60 rounded-md px-1.5 py-0.5">CRM</span>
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

      {role === "agent" && userId && <LateLeads userId={userId} />}

      {/* Mobile bottom nav */}
      <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-20 h-16 bg-white/85 backdrop-blur-xl border-t border-black/[0.06] flex overflow-x-auto px-1.5 pt-2 pb-2.5">
        {nav.map((item) => {
          const active = pathname?.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex-1 min-w-[58px] shrink-0 flex flex-col items-center gap-0.5 text-[10px] font-medium whitespace-nowrap ${
                active ? "text-[var(--accent-text)]" : "text-[#667781]"
              }`}
            >
              <span className={`h-7 w-12 rounded-full flex items-center justify-center ${active ? "bg-[var(--accent-soft)]" : ""}`}>
                <Icon name={item.icon} size={20} />
              </span>
              {role === "agent" && item.href === "/dashboard" ? "تقاريري" : item.label === "Sales Inbox" ? "Inbox" : item.label === "AI Insights" ? "Insights" : item.label.replace(/ Inbox$/, "")}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
