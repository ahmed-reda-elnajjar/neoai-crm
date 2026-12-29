import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { partnerContacts, partnerKey, partnerLeads, partnersFor, partnerStats, type PartnerLead } from "@/lib/partners";
import { formatPhone } from "@/lib/phone";
import { STAGE_LABEL } from "@/components/LeadsTable";
import { CopyLink } from "@/components/CopyLink";

// Partner companies (e.g. Smart Thinkerz) that market NeoAI courses with their own
// link (?ref=<slug>). Who sees which partner: Team → Permissions. Partners themselves log in to
// /portal (numbers only), or get the read-only /partner/<key> link.

type PLead = PartnerLead;

const SITE = "https://neoai.us.com";
const COURSES = [
  { path: "/courses/ai-automation-lab", label: "AI Automation Lab" },
  { path: "/courses/ai-powered-marketing", label: "AI-Powered Marketing" },
];

const STAGE_STYLE: Record<string, string> = {
  new: "bg-gray-100 text-gray-700",
  contacted: "bg-blue-100 text-blue-700",
  interested: "bg-green-100 text-green-700",
  negotiating: "bg-orange-100 text-orange-800",
  confirmed: "bg-[var(--navy)] text-white",
  lost: "bg-red-100 text-red-700",
};

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "Africa/Cairo" });

export default async function PartnersPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  const session = await requireRole(ACCESS.partners);
  let leads: PLead[] = [];
  let failed = false;
  try {
    leads = await partnerLeads();
  } catch {
    failed = true;
  }
  const visible = await partnersFor(session.role, session.userId);
  const partners = visible.map((x) => ({ ...x, access_key: session.isOwner ? partnerKey(x.slug) : null }));
  const current = partners.find((x) => x.slug === p) ?? partners[0];
  const mine = current ? leads.filter((l) => l.partner_slug === current.slug) : [];

  const contacts = current
    ? await partnerContacts(current.slug).catch((): Awaited<ReturnType<typeof partnerContacts>> => new Map())
    : null;

  const stats = (rows: PLead[]) => partnerStats(rows);

  return (
    <div className="p-5 md:p-8 flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-bold text-[var(--navy)]">Partners</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Companies that market our courses with their own link. Every customer who registers through a partner link
          is tagged here and in Leads.
        </p>
      </div>

      {failed && (
        <p className="bg-red-50 text-red-700 rounded-2xl p-3 text-sm">Couldn&apos;t load partner customers right now — reload the page.</p>
      )}
      {partners.length === 0 ? (
        <p className="bg-white rounded-2xl p-4 text-sm text-gray-600">No partner companies yet.</p>
      ) : (
        <>
          <div className="flex gap-2 flex-wrap">
            {partners.map((x) => {
              const s = stats(leads.filter((l) => l.partner_slug === x.slug));
              const on = x.slug === current?.slug;
              return (
                <Link
                  key={x.slug}
                  href={`/partners?p=${x.slug}`}
                  className={`rounded-2xl px-4 py-3 border text-sm ${on ? "bg-[var(--navy)] text-white border-[var(--navy)]" : "bg-white border-gray-100"}`}
                >
                  <div className="font-semibold">{x.name}</div>
                  <div className={on ? "text-white/70" : "text-gray-500"}>
                    {s.total} registrations · {s.replied} replied · {s.enrolled} enrolled
                  </div>
                </Link>
              );
            })}
          </div>

          {current && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {Object.entries({
                  Registrations: stats(mine).total,
                  [`Replied (${stats(mine).replyRate})`]: stats(mine).replied,
                  Interested: stats(mine).interested,
                  [`Enrolled (${stats(mine).conversion})`]: stats(mine).enrolled,
                }).map(([k, v]) => (
                  <div key={k} className="bg-white rounded-2xl p-4">
                    <div className="text-xs text-gray-500">{k}</div>
                    <div className="text-2xl font-bold text-[var(--navy)] mt-1">{v}</div>
                  </div>
                ))}
              </div>

              <div className="flex gap-2 flex-wrap">
                <Link href={`/partner-inbox/${current.slug}`} className="rounded-full px-4 py-2 text-sm font-semibold bg-[var(--accent)] text-white">
                  Open {current.short} Inbox →
                </Link>
                <Link href={`/portal?p=${current.slug}`} className="rounded-full px-4 py-2 text-sm font-semibold bg-white border border-gray-200 text-[var(--navy)]">
                  See their dashboard (preview)
                </Link>
              </div>

              <section className="bg-white rounded-2xl p-4 flex flex-col gap-2">
                <h2 className="text-sm font-semibold text-[var(--navy)]">
                  {current.name} — registration links for their marketing
                </h2>
                <CopyLink label="Co-branded course page ★" url={`${SITE}${current.page}`} />
                <p className="text-xs text-gray-500 mb-1">
                  Any page works as long as the link ends with <code>?ref={current.slug}</code>. The site remembers it
                  for 60 days, so it still counts if the customer moves between pages or registers later.
                </p>
                {COURSES.map((c) => (
                  <CopyLink key={c.path} label={c.label} url={`${SITE}${c.path === "/" ? "/" : c.path}?ref=${current.slug}`} />
                ))}
                {session.isOwner && current.access_key && (
                  <div className="mt-2 pt-3 border-t border-gray-100">
                    <CopyLink label="Their dashboard (login)" url="https://neoai-crm-app.vercel.app/login" />
                    <CopyLink
                      label="Read-only link (no login)"
                      url={`https://neoai-crm-app.vercel.app/partner/${current.access_key}`}
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Numbers, courses, replied and status only (no names, phones or chats). Create their login in{" "}
                      <Link href="/team/permissions" className="underline">Team → Permissions</Link>.
                    </p>
                  </div>
                )}
              </section>

              <section className="bg-white rounded-2xl overflow-x-auto">
                <h2 className="text-sm font-semibold text-[var(--navy)] px-4 pt-4 pb-2">
                  Customers from {current.name} ({mine.length})
                </h2>
                {mine.length === 0 ? (
                  <p className="text-sm text-gray-500 px-4 pb-4">
                    Nobody has registered through their link yet.
                  </p>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="text-xs text-gray-500 bg-gray-50">
                      <tr>
                        {["Date", "Name", "Phone", "Email", "NeoAI offers", "Course", "Replied", "Status", "Salesperson"].map((h) => (
                          <th key={h} className="text-left font-medium px-4 py-2">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {mine.map((l) => {
                        const c = l.phone ? contacts?.get(l.phone) : undefined;
                        return (
                        <tr key={l.uid} className="border-t border-gray-100">
                          <td className="px-4 py-2 whitespace-nowrap">{fmt(l.created_at)}</td>
                          <td className="px-4 py-2">
                            <Link href={`/partner-inbox/${current.slug}?uid=${encodeURIComponent(l.uid)}`} className="font-semibold text-[var(--navy)] hover:underline">
                              {l.name || "—"}
                            </Link>
                          </td>
                          <td className="px-4 py-2 whitespace-nowrap" dir="ltr">
                            {l.phone && /^[1-9]\d{9,14}$/.test(l.phone) ? formatPhone(l.phone) : "—"}
                          </td>
                          <td className="px-4 py-2 whitespace-nowrap" dir="ltr">{c?.email ?? "—"}</td>
                          <td className="px-4 py-2">
                            {!c ? "—" : c.marketing_consent ? <span className="text-green-700 font-medium">Agreed</span> : <span className="text-gray-400">No</span>}
                          </td>
                          <td className="px-4 py-2">{l.track || "—"}</td>
                          <td className="px-4 py-2">{l.replied ? <span className="text-green-700 font-medium">Yes</span> : <span className="text-gray-400">Not yet</span>}</td>
                          <td className="px-4 py-2">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STAGE_STYLE[l.stage] ?? STAGE_STYLE.new}`}>
                              {STAGE_LABEL[l.stage] ?? l.stage}
                            </span>
                          </td>
                          <td className="px-4 py-2">{l.assigned_agent_name || <span className="text-gray-400">Unassigned</span>}</td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
