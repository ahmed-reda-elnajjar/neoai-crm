import { partnerStats } from "@/lib/partners";

// What a partner company sees about the customers it brought: numbers, course, whether the
// customer replied on WhatsApp, and status. Never names, phones or chats.

export type PartnerRow = { created_at: string; course: string | null; stage: string; replied: boolean };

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
  new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Muscat" });

export function PartnerReport({ rows }: { rows: PartnerRow[] }) {
  const s = partnerStats(rows);
  const byStage = ORDER.map((st) => ({ st, n: rows.filter((r) => r.stage === st).length }));
  const courses = new Map<string, number>();
  rows.forEach((r) => courses.set(r.course || "Not chosen yet", (courses.get(r.course || "Not chosen yet") ?? 0) + 1));

  const funnel = [
    { k: "Registered", v: s.total, hint: "Sent the form" },
    { k: "Replied", v: s.replied, hint: `${s.replyRate} wrote back on WhatsApp` },
    { k: "Interested", v: s.interested, hint: "Talking about joining" },
    { k: "Enrolled", v: s.enrolled, hint: `${s.conversion} accepted & joined` },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {funnel.map((c) => (
          <div key={c.k} className="bg-white rounded-2xl p-4">
            <div className="text-xs text-gray-500">{c.k}</div>
            <div className="text-3xl font-bold text-[var(--navy)] mt-1 tabular-nums">{c.v}</div>
            <div className="text-xs text-gray-500 mt-1">{c.hint}</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {[
          { k: "This month", v: s.month },
          { k: "Waiting for a reply", v: s.waiting },
          { k: "Not joining", v: s.lost },
        ].map((c) => (
          <div key={c.k} className="bg-white rounded-2xl px-4 py-3 flex items-center justify-between gap-2">
            <span className="text-xs text-gray-500">{c.k}</span>
            <span className="text-lg font-bold text-[var(--navy)] tabular-nums">{c.v}</span>
          </div>
        ))}
      </div>

      <div className="grid md:grid-cols-2 gap-3">
        <section className="bg-white rounded-2xl p-4">
          <h2 className="text-sm font-semibold text-[var(--navy)] mb-3">By status</h2>
          <div className="flex flex-col gap-2">
            {byStage.map(({ st, n }) => (
              <div key={st} className="flex items-center gap-3 text-sm">
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium w-28 text-center ${STAGE[st].cls}`}>{STAGE[st].label}</span>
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

      <section className="bg-white rounded-2xl overflow-x-auto">
        <h2 className="text-sm font-semibold text-[var(--navy)] px-4 pt-4 pb-2">Registrations ({rows.length})</h2>
        {rows.length === 0 ? (
          <p className="text-sm text-gray-500 px-4 pb-4">Customers who register through your link will appear here.</p>
        ) : (
          <table className="w-full text-sm min-w-[520px]">
            <thead className="text-xs text-gray-500 bg-gray-50">
              <tr>
                {["#", "Date", "Course", "Replied", "Status"].map((h) => (
                  <th key={h} className="text-left font-medium px-4 py-2">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-gray-100">
                  <td className="px-4 py-2 text-gray-400 tabular-nums">{rows.length - i}</td>
                  <td className="px-4 py-2 whitespace-nowrap">{fmtDate(r.created_at)}</td>
                  <td className="px-4 py-2">{r.course || "—"}</td>
                  <td className="px-4 py-2">
                    {r.replied ? <span className="text-green-700 font-medium">Yes</span> : <span className="text-gray-400">Not yet</span>}
                  </td>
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
    </div>
  );
}

export function PartnerHeader({ partnerName, logo, right }: { partnerName: string; logo?: string; right?: React.ReactNode }) {
  return (
    <header className="bg-[var(--navy)] text-white">
      <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 bg-white rounded-full px-4 py-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/neoai-logo-navy.png" alt="NeoAI" className="h-6 w-auto" />
          <span className="text-gray-400 font-semibold">×</span>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={partnerName} className="h-6 w-auto" />
          ) : (
            <span className="font-semibold text-[var(--navy)]">{partnerName}</span>
          )}
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-xs text-white/60">Partner dashboard</div>
            <div className="font-semibold">{partnerName}</div>
          </div>
          {right}
        </div>
      </div>
    </header>
  );
}
