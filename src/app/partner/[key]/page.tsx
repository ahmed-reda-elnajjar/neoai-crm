import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { partnerByKey, partnerLeads } from "@/lib/partners";
import { PartnerHeader, PartnerReport, type PartnerRow } from "@/components/PartnerReport";

// Read-only share link for a partner company: /partner/<access_key> (no login). Same numbers
// as the partner's login dashboard (/portal) — no names, phones or chats.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Partner report · NeoAI", robots: { index: false, follow: false } };

export default async function PartnerPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^[a-f0-9]{32}$/.test(key)) notFound();
  const partner = partnerByKey(key);
  if (!partner) notFound();

  let rows: PartnerRow[] = [];
  try {
    rows = (await partnerLeads())
      .filter((l) => l.partner_slug === partner.slug)
      .map((l) => ({ created_at: l.created_at, course: l.track, stage: l.stage, replied: l.replied }));
  } catch {
    rows = [];
  }

  return (
    <main className="min-h-screen bg-[var(--background)]">
      <PartnerHeader partnerName={partner.name} logo={partner.logo} />
      <div className="max-w-5xl mx-auto px-5 py-6 flex flex-col gap-5">
        <PartnerReport rows={rows} />
        <p className="text-xs text-gray-400 text-center">
          Updated live from the NeoAI CRM. Customer names and phone numbers are kept private.
        </p>
      </div>
    </main>
  );
}
