import { notFound } from "next/navigation";
import Image from "next/image";
import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";

// A partner company's own page: /partner/<access_key>. No login; the key is the
// secret (from wa_bot.partners). Shows only numbers, courses and statuses of the
// customers who registered through the partner's link — no names, phones or chats.

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Partner report · NeoAI", robots: { index: false, follow: false } };

type Row = { partner_name: string; created_at: string; course: string | null; stage: string };

const STAGE: Record<string, { label: string; cls: string }> = {
  new: { label: "New", cls: "bg-gray-100 text-gray-700" },
  contacted: { label: "Contacted", cls: "bg-blue-100 text-blue-700" },
  interested: { label: "Interested", cls: "bg-green-100 text-green-700" },
  negotiating: { label: "Negotiating", cls: "bg-orange-100 text-orange-800" },
  confirmed: { label: "Enrolled ✓", cls: "bg-[var(--navy)] text-white" },
  lost: { label: "Not joining", cls: "bg-red-100 text-red-700" },
};
const ORDER = ["new", "contacted", "interested", "negotiating", "confirmed", "lost"];

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Cairo" });

export default async function PartnerPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^[a-zA-Z0-9]{16,64}$/.test(key)) notFound();

  let name: string | null = null;
  let rows: Row[] = [];
  try {
    const db = createServiceClient();
    const [n, r] = await Promise.all([
      db.rpc("crm_partner_name", { p_key: key }),
      db.rpc("crm_partner_report", { p_key: key }),
    ]);
    name = (n.data as string | null) ?? null;
    rows = (r.data ?? []) as Row[];
  } catch {
    name = null;
  }
  if (!name) notFound();

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const thisMonth = rows.filter((r) => new Date(r.created_at) >= monthStart).length;
  const enrolled = rows.filter((r) => r.stage === "confirmed").length;
  const byStage = ORDER.map((s) => ({ s, n: rows.filter((r) => r.stage === s).length }));
  const courses = new Map<string, number>();
  rows.forEach((r) => courses.set(r.course || "Not chosen yet", (courses.get(r.course || "Not chosen yet") ?? 0) + 1));

  return (
    <main className="min-h-screen bg-[var(--background)]">
      <header className="bg-[var(--navy)] text-white">
        <div className="max-w-5xl mx-auto px-5 py-5 flex items-center justify-between gap-4">
          <Image src="/brand/neoai-logo-white.png" alt="NeoAI" width={120} height={32} className="h-8 w-auto" />
          <div className="text-right">
            <div className="text-xs text-white/60">Partner report</div>
            <div className="font-semibold">{name}</div>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-5 py-6 flex flex-col gap-5">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { k: "Registrations", v: rows.length },
            { k: "This month", v: thisMonth },
            { k: "Enrolled", v: enrolled },
            { k: "Conversion", v: rows.length ? `${Math.round((enrolled / rows.length) * 100)}%` : "—" },
          ].map((c) => (
            <div key={c.k} className="bg-white rounded-2xl p-4">
              <div className="text-xs text-gray-500">{c.k}</div>
              <div className="text-2xl font-bold text-[var(--navy)] mt-1">{c.v}</div>
            </div>
          ))}
        </div>

        <div className="grid md:grid-cols-2 gap-3">
          <section className="bg-white rounded-2xl p-4">
            <h2 className="text-sm font-semibold text-[var(--navy)] mb-3">By status</h2>
            <div className="flex flex-col gap-2">
              {byStage.map(({ s, n }) => (
                <div key={s} className="flex items-center gap-3 text-sm">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium w-28 text-center ${STAGE[s].cls}`}>{STAGE[s].label}</span>
                  <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full bg-[var(--accent)]" style={{ width: rows.length ? `${(n / rows.length) * 100}%` : 0 }} />
                  </div>
                  <span className="w-8 text-right font-semibold tabular-nums">{n}</span>
                </div>
              ))}
            </div>
          </section>
          <section className="bg-white rounded-2xl p-4">
            <h2 className="text-sm font-semibold text-[var(--navy)] mb-3">By course</h2>
            {courses.size === 0 ? (
              <p className="text-sm text-gray-500">No registrations yet.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {[...courses.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => (
                  <li key={c} className="flex justify-between gap-3">
                    <span className="text-gray-700">{c}</span>
                    <span className="font-semibold tabular-nums">{n}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="bg-white rounded-2xl overflow-hidden">
          <h2 className="text-sm font-semibold text-[var(--navy)] px-4 pt-4 pb-2">Registrations</h2>
          {rows.length === 0 ? (
            <p className="text-sm text-gray-500 px-4 pb-4">
              Customers who register through your link will appear here.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-gray-500 bg-gray-50">
                <tr>
                  <th className="text-left font-medium px-4 py-2">#</th>
                  <th className="text-left font-medium px-4 py-2">Date</th>
                  <th className="text-left font-medium px-4 py-2">Course</th>
                  <th className="text-left font-medium px-4 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-t border-gray-100">
                    <td className="px-4 py-2 text-gray-400 tabular-nums">{rows.length - i}</td>
                    <td className="px-4 py-2">{fmtDate(r.created_at)}</td>
                    <td className="px-4 py-2">{r.course || "—"}</td>
                    <td className="px-4 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${(STAGE[r.stage] ?? STAGE.new).cls}`}>
                        {(STAGE[r.stage] ?? STAGE.new).label}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <p className="text-xs text-gray-400 text-center">
          Updated live from the NeoAI CRM. Customer names and phone numbers are kept private.
        </p>
      </div>
    </main>
  );
}
