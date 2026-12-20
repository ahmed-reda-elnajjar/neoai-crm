import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSession } from "@/lib/auth";
import { homeFor } from "@/lib/types";
import { PARTNERS, partnerBySlug, partnerLeads, partnersFor } from "@/lib/partners";
import { PartnerHeader, PartnerReport, type PartnerRow } from "@/components/PartnerReport";
import { PortalSignOut } from "@/components/PortalSignOut";

// Partner company dashboard (login). A partner login sees only its own customers' numbers.
// Staff who can see a partner can preview it with ?p=<slug>.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Partner dashboard · NeoAI", robots: { index: false, follow: false } };

export default async function PortalPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  const session = await getSession();
  if (!session) redirect("/login");

  let slug: string | null = null;
  if (session.role === "partner") {
    slug = session.partnerSlug;
  } else {
    const allowed = await partnersFor(session.role, session.userId);
    slug = allowed.find((x) => x.slug === p)?.slug ?? allowed[0]?.slug ?? null;
    if (!slug) redirect(homeFor(session.role));
  }
  const partner = slug ? partnerBySlug(slug) : undefined;
  if (!partner) redirect("/login");

  let rows: PartnerRow[] = [];
  let failed = false;
  try {
    rows = (await partnerLeads())
      .filter((l) => l.partner_slug === partner.slug)
      .map((l) => ({ created_at: l.created_at, course: l.track, stage: l.stage, replied: l.replied }));
  } catch {
    failed = true;
  }

  return (
    <main className="min-h-screen bg-[var(--background)]">
      <PartnerHeader partnerName={partner.name} logo={partner.logo} right={<PortalSignOut />} />
      <div className="max-w-5xl mx-auto px-5 py-6 flex flex-col gap-5">
        {session.role !== "partner" && (
          <p className="bg-[var(--accent-soft)] text-[var(--accent-text)] rounded-2xl px-4 py-3 text-sm">
            Preview: this is exactly what {partner.name} sees when they log in.
            {PARTNERS.length > 1 && " Switch partner with ?p=<slug>."}
          </p>
        )}
        {failed && <p className="bg-red-50 text-red-700 rounded-2xl p-3 text-sm">Couldn&apos;t load the numbers right now — reload the page.</p>}
        <PartnerReport rows={rows} />
        <p className="text-xs text-gray-400 text-center">
          Updated live from the NeoAI CRM. Customer names, phone numbers and chats stay private with the NeoAI sales team.
        </p>
      </div>
    </main>
  );
}
