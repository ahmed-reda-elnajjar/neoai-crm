import Link from "next/link";

export function TeamTabs({ active }: { active: "members" | "permissions" }) {
  const tabs = [
    { key: "members", href: "/team", label: "Members" },
    { key: "permissions", href: "/team/permissions", label: "Permissions · Partners" },
  ];
  return (
    <div role="tablist" className="flex gap-1 p-1 rounded-xl bg-black/[0.05] self-start">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          role="tab"
          aria-selected={active === t.key}
          className={`px-4 py-2 rounded-lg text-sm font-semibold ${active === t.key ? "bg-white text-[var(--navy)] shadow-sm" : "text-gray-500 hover:text-[var(--navy)]"}`}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}
