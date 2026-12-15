import Link from "next/link";
import type { LeadStage } from "@/lib/types";
import { formatPhone } from "@/lib/phone";
import { dayKey } from "@/lib/activity";

// Calendar-style daily leads report (Dashboard): a month grid where each day
// shows how many leads came in and whether the team reached them all; tap a
// day for who answered, how fast, and what happened to each lead.

export type ReportRow = {
  uid: string;
  name: string | null;
  phone: string | null;
  track: string | null;
  source: string | null;
  created_at: string;
  stage: LeadStage;
  assigned_agent_name: string | null;
  needs_followup: boolean;
  followup_reason: string | null;
  first_contact_at: string | null;
  first_contact_by: string | null;
  first_contact_kind: "text" | "call" | null;
  handlers: string[];
  sales_msgs: number;
  calls: number;
  customer_msgs: number;
  ai_msgs: number;
};

const TZ = "Africa/Cairo";
const UNKNOWN = "غير مسجّل";
const WEEK = ["S", "S", "M", "T", "W", "T", "F"]; // Saturday first, like the phone calendar
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const STAGE_AR: Record<LeadStage, string> = {
  new: "جديد",
  contacted: "اتكلمنا معاه",
  interested: "مهتم",
  negotiating: "بيتفاوض",
  confirmed: "اشترك ✓",
  lost: "ضاع",
};
const STAGE_DARK: Record<LeadStage, string> = {
  new: "bg-gray-100 text-gray-700",
  contacted: "bg-sky-50 text-sky-700",
  interested: "bg-violet-50 text-violet-700",
  negotiating: "bg-amber-50 text-amber-800",
  confirmed: "bg-[var(--accent-soft)] text-[var(--accent-text)]",
  lost: "bg-red-50 text-red-700",
};
const STAGE_BAR: Record<LeadStage, string> = {
  new: "bg-gray-300",
  contacted: "bg-sky-500",
  interested: "bg-violet-500",
  negotiating: "bg-amber-500",
  confirmed: "bg-[var(--accent)]",
  lost: "bg-red-500",
};
const STAGE_ORDER: LeadStage[] = ["confirmed", "negotiating", "interested", "contacted", "new", "lost"];

export function monthOf(k: string) {
  return k.slice(0, 7);
}
export function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
// How many days back from today the report must reach to cover the whole month.
export function daysBackTo(month: string, today: string) {
  const diff = (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${month}-01T12:00:00Z`)) / 86400_000;
  return Math.min(366, Math.max(1, Math.round(diff) + 1));
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("ar-EG-u-nu-latn", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
}
function fmtDayLong(k: string) {
  return new Date(`${k}T12:00:00Z`).toLocaleDateString("ar-EG-u-nu-latn", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
}
function fmtGap(ms: number | null) {
  if (ms == null || !Number.isFinite(ms)) return "—";
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} د`;
  const h = Math.round(min / 6) / 10;
  if (h < 24) return `${h} س`;
  return `${Math.round(h / 24)} يوم`;
}
function median(xs: number[]) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const gapOf = (r: ReportRow) =>
  r.first_contact_at ? new Date(r.first_contact_at).getTime() - new Date(r.created_at).getTime() : null;
function countBy<T>(xs: T[], key: (x: T) => string) {
  const m = new Map<string, number>();
  for (const x of xs) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

export function DailyCalendar({
  rows,
  month,
  day,
  today,
  hrefFor,
}: {
  rows: ReportRow[];
  month: string; // "2026-12"
  day: string; // selected "2026-12-15"
  today: string;
  hrefFor: (p: { month?: string; day?: string }) => string;
}) {
  const byDay = new Map<string, ReportRow[]>();
  for (const r of rows) {
    const k = dayKey(r.created_at);
    byDay.set(k, [...(byDay.get(k) ?? []), r]);
  }

  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 1) % 7; // blanks before the 1st (Sat-first week)
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
  while (cells.length % 7) cells.push(null);

  const monthRows = rows.filter((r) => monthOf(dayKey(r.created_at)) === month);
  const monthReached = monthRows.filter((r) => r.first_contact_at).length;
  const canNext = month < monthOf(today);

  const list = (byDay.get(day) ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const reached = list.filter((r) => r.first_contact_at);
  const who = countBy(reached, (r) => r.first_contact_by || UNKNOWN);
  const stages = countBy(list, (r) => r.stage).sort(
    (a, b) => STAGE_ORDER.indexOf(a[0] as LeadStage) - STAGE_ORDER.indexOf(b[0] as LeadStage),
  );
  const gap = median(list.map(gapOf).filter((x): x is number => x != null));

  return (
    <section id="daily" className="flex flex-col gap-4 scroll-mt-4">
      {/* Calendar (phone-calendar look) */}
      <div className="bg-white rounded-[28px] overflow-hidden shadow-sm">
        <div className="bg-[var(--navy)] text-white">
        <div className="flex items-center justify-between px-5 pt-5">
          <Link
            href={hrefFor({ month: shiftMonth(month, -1), day: undefined })}
            scroll={false}
            className="h-10 pl-3 pr-4 rounded-full bg-white/15 hover:bg-white/25 flex items-center gap-1.5 text-[15px] font-semibold"
            aria-label="الشهر اللي فات"
          >
            <span className="text-lg leading-none">‹</span> {MONTHS_EN[(m + 10) % 12].slice(0, 3)}
          </Link>
          <div className="text-[12px] text-white/70 text-center" dir="rtl">
            التقرير اليومي
            <div className="text-white font-semibold">
              <span>{monthRows.length} ليد</span>
              <span className="text-white/50"> · </span>
              <span>وصلنا لـ {monthReached}</span>
            </div>
          </div>
          {canNext ? (
            <Link
              href={hrefFor({ month: shiftMonth(month, 1), day: undefined })}
              scroll={false}
              className="h-10 pl-4 pr-3 rounded-full bg-white/15 hover:bg-white/25 flex items-center gap-1.5 text-[15px] font-semibold"
              aria-label="الشهر اللي جاي"
            >
              {MONTHS_EN[m % 12].slice(0, 3)} <span className="text-lg leading-none">›</span>
            </Link>
          ) : (
            <Link
              href={hrefFor({ month: monthOf(today), day: today })}
              scroll={false}
              className="h-10 px-4 rounded-full bg-white text-[var(--navy)] flex items-center text-[15px] font-semibold"
            >
              Today
            </Link>
          )}
        </div>

        <h2 className="px-5 pt-4 pb-5 text-[34px] md:text-[40px] font-bold tracking-tight leading-none">
          {MONTHS_EN[m - 1]} <span className="text-white/55 font-semibold text-[22px]">{y}</span>
        </h2>

        </div>

        <div className="grid grid-cols-7 text-center text-[12px] font-semibold pt-3 pb-2 border-b border-gray-100" dir="ltr">
          {WEEK.map((w, i) => (
            <div key={i} className={i === 0 || i === 6 ? "text-gray-400" : "text-gray-600"}>
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7" dir="ltr">
          {cells.map((k, i) => {
            const col = i % 7;
            const weekend = col === 0 || col === 6;
            if (!k) return <div key={i} className="h-[76px] md:h-[88px] border-b border-gray-100" />;
            const n = byDay.get(k)?.length ?? 0;
            const missed = (byDay.get(k) ?? []).filter((r) => !r.first_contact_at).length;
            const future = k > today;
            const isToday = k === today;
            const isSel = k === day;
            const num = Number(k.slice(8));
            const dot = !n ? "" : missed === 0 ? "bg-[var(--accent)]" : missed / n > 0.3 ? "bg-red-500" : "bg-amber-400";
            const content = (
              <>
                <span
                  className={`w-11 h-11 md:w-12 md:h-12 rounded-full flex items-center justify-center text-[22px] md:text-[24px] font-semibold ${
                    isToday
                      ? "bg-[var(--accent)] text-white"
                      : isSel
                        ? "bg-[var(--accent-soft)] text-[var(--accent-text)] ring-2 ring-[var(--accent)]"
                        : future || weekend
                          ? "text-gray-400"
                          : "text-[var(--foreground)]"
                  }`}
                >
                  {num}
                </span>
                <span className="h-4 flex items-center gap-1 text-[11px] font-semibold text-gray-500">
                  {n > 0 && (
                    <>
                      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
                      {n}
                    </>
                  )}
                </span>
              </>
            );
            return future ? (
              <div key={k} className="h-[76px] md:h-[88px] border-b border-gray-100 flex flex-col items-center justify-center gap-0.5">
                {content}
              </div>
            ) : (
              <Link
                key={k}
                href={hrefFor({ month, day: k })}
                scroll={false}
                aria-label={`${fmtDayLong(k)}: ${n} ليد`}
                className={`h-[76px] md:h-[88px] border-b border-gray-100 flex flex-col items-center justify-center gap-0.5 ${isSel && isToday ? "ring-2 ring-inset ring-[var(--accent-soft-border)]" : ""}`}
              >
                {content}
              </Link>
            );
          })}
        </div>

        <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 px-5 py-3 text-[11.5px] text-gray-500 border-t border-gray-100" dir="rtl">
          <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />وصلنا لكل الليدز</span>
          <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-amber-400" />فاضل شوية</span>
          <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-red-500" />أكتر من 30% ما حدش رد</span>
        </div>
      </div>

      {/* Selected day — same dark, phone-calendar style */}
      <div className="bg-white rounded-[28px] p-4 md:p-5 flex flex-col gap-4 shadow-sm" dir="rtl">
        <div className="flex items-end justify-between gap-2 px-1">
          <div>
            <div className="text-[13px] font-semibold text-[var(--accent-text)]">{day === today ? "النهارده" : "\u00a0"}</div>
            <h3 className="text-[24px] md:text-[28px] font-bold leading-tight text-[var(--navy)]">{fmtDayLong(day)}</h3>
          </div>
          <span className="text-[12px] text-gray-400 pb-1">اضغط على أي يوم</span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <Mini label="ليدز جت" value={list.length} />
          <Mini label="اتواصلنا معاهم" value={reached.length} tone="text-[var(--accent-text)]" />
          <Mini label="ما حدش رد" value={list.length - reached.length} tone={list.length - reached.length ? "text-[var(--danger)]" : ""} />
          <Mini label="أول تواصل (وسيط)" value={fmtGap(gap)} tone="text-[var(--navy)]" />
        </div>

        {list.length > 0 && (
          <div className="bg-[var(--background)] rounded-2xl divide-y divide-white text-[13px]">
            <div className="flex flex-wrap items-center gap-1.5 px-4 py-3">
              <span className="text-gray-500 me-1">مين رد</span>
              {who.length ? (
                who.map(([n, c]) => (
                  <span key={n} className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${n === UNKNOWN ? "bg-white text-gray-500" : "bg-[var(--accent-soft)] text-[var(--accent-text)]"}`}>
                    {n} × {c}
                  </span>
                ))
              ) : (
                <span className="text-[var(--danger)] font-semibold">ولا حد لسه</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 px-4 py-3">
              <span className="text-gray-500 me-1">إيه اللي حصل</span>
              {stages.map(([s, c]) => (
                <span key={s} className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${STAGE_DARK[s as LeadStage]}`}>
                  {STAGE_AR[s as LeadStage] ?? s} {c}
                </span>
              ))}
            </div>
          </div>
        )}

        {list.length === 0 ? (
          <p className="text-sm text-gray-500 px-1 pb-1">ما جاش ليدز في اليوم ده.</p>
        ) : (
          <ul className="border border-gray-100 rounded-2xl overflow-hidden">
            {list.map((r, idx) => (
              <li key={r.uid} className={`flex gap-3 px-3 py-3 ${idx ? "border-t border-gray-100" : ""}`}>
                {/* time column + colored bar, like calendar events */}
                <div className="w-12 shrink-0 text-[12px] text-gray-500 pt-0.5 text-center" dir="ltr">
                  {fmtTime(r.created_at)}
                </div>
                <span className={`w-1 shrink-0 rounded-full ${STAGE_BAR[r.stage]}`} />
                <div className="min-w-0 flex-1 flex flex-col gap-1">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/inbox?uid=${encodeURIComponent(r.uid)}`} className="font-semibold text-[15px] text-[var(--navy)] hover:underline truncate" dir="auto">
                      {r.name || r.uid}
                    </Link>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${STAGE_DARK[r.stage]}`}>{STAGE_AR[r.stage] ?? r.stage}</span>
                  </div>
                  <div className="text-[12px] text-gray-500 flex flex-wrap gap-x-2">
                    {r.track && <span dir="auto">{r.track}</span>}
                    {r.phone && <span dir="ltr">{formatPhone(r.phone)}</span>}
                  </div>
                  <div className="text-[12.5px] flex flex-wrap gap-x-3 gap-y-1 text-gray-700">
                    {r.first_contact_at ? (
                      <span>
                        {r.first_contact_kind === "call" ? "📞" : "💬"} <b className="text-[var(--foreground)]">{r.first_contact_by || UNKNOWN}</b> بعد {fmtGap(gapOf(r))}
                      </span>
                    ) : (
                      <span className="text-[var(--danger)] font-semibold">ما حدش رد لسه</span>
                    )}
                    <span className="text-gray-500">
                      {r.sales_msgs} رسالة · {r.calls} مكالمة
                    </span>
                    <span className={r.customer_msgs > 0 ? "text-[var(--accent-text)] font-semibold" : "text-gray-400"}>
                      {r.customer_msgs > 0 ? `العميل رد (${r.customer_msgs})` : "العميل ما ردش"}
                    </span>
                  </div>
                  {(r.handlers.length > 1 || r.needs_followup) && (
                    <div className="text-[12px] flex flex-wrap gap-x-3 text-gray-500">
                      {r.handlers.length > 1 && <span>اتعامل معاه: {r.handlers.join("، ")}</span>}
                      {r.needs_followup && <span className="text-amber-700">• {r.followup_reason || "يحتاج متابعة"}</span>}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function Mini({ label, value, tone }: { label: string; value: number | string; tone?: string }) {
  return (
    <div className="bg-[var(--background)] rounded-2xl px-3.5 py-3">
      <div className="text-[11.5px] text-gray-500">{label}</div>
      <div className={`text-[26px] leading-tight font-bold ${tone ?? "text-[var(--foreground)]"}`}>{value}</div>
    </div>
  );
}
