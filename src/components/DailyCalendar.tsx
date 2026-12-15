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
const STAGE_TONE: Record<LeadStage, string> = {
  new: "bg-gray-100 text-gray-700",
  contacted: "bg-sky-50 text-sky-700",
  interested: "bg-violet-50 text-violet-700",
  negotiating: "bg-amber-50 text-amber-800",
  confirmed: "bg-emerald-50 text-emerald-700",
  lost: "bg-red-50 text-red-700",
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
      <div className="bg-black text-white rounded-[28px] overflow-hidden shadow-sm">
        <div className="flex items-center justify-between px-5 pt-5">
          <Link
            href={hrefFor({ month: shiftMonth(month, -1), day: undefined })}
            scroll={false}
            className="h-10 pl-3 pr-4 rounded-full bg-white/[0.12] flex items-center gap-1.5 text-[15px] font-semibold"
            aria-label="الشهر اللي فات"
          >
            <span className="text-lg leading-none">‹</span> {MONTHS_EN[(m + 10) % 12].slice(0, 3)}
          </Link>
          <div className="text-[12px] text-white/60 text-center">
            التقرير اليومي
            <div className="text-white/90 font-semibold">
              {monthRows.length} ليد · وصلنا لـ {monthReached}
            </div>
          </div>
          {canNext ? (
            <Link
              href={hrefFor({ month: shiftMonth(month, 1), day: undefined })}
              scroll={false}
              className="h-10 pl-4 pr-3 rounded-full bg-white/[0.12] flex items-center gap-1.5 text-[15px] font-semibold"
              aria-label="الشهر اللي جاي"
            >
              {MONTHS_EN[m % 12].slice(0, 3)} <span className="text-lg leading-none">›</span>
            </Link>
          ) : (
            <Link
              href={hrefFor({ month: monthOf(today), day: today })}
              scroll={false}
              className="h-10 px-4 rounded-full bg-white/[0.12] flex items-center text-[15px] font-semibold"
            >
              Today
            </Link>
          )}
        </div>

        <h2 className="px-5 pt-4 pb-3 text-[34px] md:text-[40px] font-bold tracking-tight leading-none">
          {MONTHS_EN[m - 1]} <span className="text-white/40 font-semibold text-[22px]">{y}</span>
        </h2>

        <div className="grid grid-cols-7 text-center text-[12px] font-semibold pb-2 border-b border-white/15" dir="ltr">
          {WEEK.map((w, i) => (
            <div key={i} className={i === 0 || i === 6 ? "text-white/45" : "text-white/85"}>
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7" dir="ltr">
          {cells.map((k, i) => {
            const col = i % 7;
            const weekend = col === 0 || col === 6;
            if (!k) return <div key={i} className="h-[76px] md:h-[88px] border-b border-white/[0.12]" />;
            const n = byDay.get(k)?.length ?? 0;
            const missed = (byDay.get(k) ?? []).filter((r) => !r.first_contact_at).length;
            const future = k > today;
            const isToday = k === today;
            const isSel = k === day;
            const num = Number(k.slice(8));
            const dot = !n ? "" : missed === 0 ? "bg-[#30D158]" : missed / n > 0.3 ? "bg-[#FF453A]" : "bg-[#FFD60A]";
            const content = (
              <>
                <span
                  className={`w-11 h-11 md:w-12 md:h-12 rounded-full flex items-center justify-center text-[22px] md:text-[24px] font-semibold ${
                    isToday
                      ? "bg-[#EB4D4B] text-white"
                      : isSel
                        ? "bg-white text-black"
                        : future || weekend
                          ? "text-white/45"
                          : "text-white"
                  }`}
                >
                  {num}
                </span>
                <span className="h-4 flex items-center gap-1 text-[11px] font-semibold text-white/70">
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
              <div key={k} className="h-[76px] md:h-[88px] border-b border-white/[0.12] flex flex-col items-center justify-center gap-0.5">
                {content}
              </div>
            ) : (
              <Link
                key={k}
                href={hrefFor({ month, day: k })}
                scroll={false}
                aria-label={`${fmtDayLong(k)}: ${n} ليد`}
                className={`h-[76px] md:h-[88px] border-b border-white/[0.12] flex flex-col items-center justify-center gap-0.5 ${isSel && isToday ? "ring-2 ring-inset ring-white/30" : ""}`}
              >
                {content}
              </Link>
            );
          })}
        </div>

        <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 px-5 py-3 text-[11.5px] text-white/60" dir="rtl">
          <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-[#30D158]" />وصلنا لكل الليدز</span>
          <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-[#FFD60A]" />فاضل شوية</span>
          <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-[#FF453A]" />أكتر من 30% ما حدش رد</span>
        </div>
      </div>

      {/* Selected day */}
      <div className="bg-white rounded-2xl shadow-sm p-4 md:p-5 flex flex-col gap-4" dir="rtl">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-bold text-[var(--navy)]">
            {fmtDayLong(day)}
            {day === today && <span className="ms-2 text-[12px] text-[#EB4D4B]">النهارده</span>}
          </h3>
          <span className="text-[12.5px] text-gray-500">اضغط على أي يوم في الكالندر</span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          <Mini label="ليدز جت" value={list.length} />
          <Mini label="اتواصلنا معاهم" value={reached.length} />
          <Mini label="ما حدش رد" value={list.length - reached.length} tone={list.length - reached.length ? "text-[var(--danger)]" : ""} />
          <Mini label="أول تواصل (وسيط)" value={fmtGap(gap)} />
        </div>

        {list.length > 0 && (
          <div className="flex flex-col gap-2 text-[13px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-gray-500 me-1">مين رد:</span>
              {who.length ? (
                who.map(([n, c]) => (
                  <span key={n} className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${n === UNKNOWN ? "bg-gray-100 text-gray-500" : "bg-[var(--accent-soft)] text-[var(--accent-text)]"}`}>
                    {n} × {c}
                  </span>
                ))
              ) : (
                <span className="text-[var(--danger)] font-semibold">ولا حد لسه</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-gray-500 me-1">إيه اللي حصل:</span>
              {stages.map(([s, c]) => (
                <span key={s} className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${STAGE_TONE[s as LeadStage]}`}>
                  {STAGE_AR[s as LeadStage] ?? s} {c}
                </span>
              ))}
            </div>
          </div>
        )}

        {list.length === 0 ? (
          <p className="text-sm text-gray-500">ما جاش ليدز في اليوم ده.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-gray-100 border-t border-gray-100">
            {list.map((r) => (
              <li key={r.uid} className="py-3 flex flex-col gap-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/inbox?uid=${encodeURIComponent(r.uid)}`} className="font-semibold text-[14px] text-[var(--navy)] hover:underline" dir="auto">
                      {r.name || r.uid}
                    </Link>
                    <div className="text-[12px] text-gray-500 flex flex-wrap gap-x-2">
                      <span>جه {fmtTime(r.created_at)}</span>
                      {r.track && <span dir="auto">· {r.track}</span>}
                      {r.phone && <span dir="ltr">· {formatPhone(r.phone)}</span>}
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${STAGE_TONE[r.stage]}`}>{STAGE_AR[r.stage] ?? r.stage}</span>
                </div>
                <div className="text-[12.5px] flex flex-wrap gap-x-3 gap-y-1">
                  {r.first_contact_at ? (
                    <span>
                      أول رد: <b>{r.first_contact_by || UNKNOWN}</b> {r.first_contact_kind === "call" ? "📞" : "💬"} بعد {fmtGap(gapOf(r))}
                    </span>
                  ) : (
                    <span className="text-[var(--danger)] font-semibold">ما حدش رد لسه</span>
                  )}
                  {r.handlers.length > 1 && <span className="text-gray-500">اتعامل معاه: {r.handlers.join("، ")}</span>}
                  <span className="text-gray-500">
                    {r.sales_msgs} رسالة · {r.calls} مكالمة
                  </span>
                  <span className={r.customer_msgs > 0 ? "text-[var(--success)] font-semibold" : "text-gray-400"}>
                    {r.customer_msgs > 0 ? `العميل رد (${r.customer_msgs})` : "العميل ما ردش"}
                  </span>
                  {r.needs_followup && <span className="text-[#7A5200]">• {r.followup_reason || "يحتاج متابعة"}</span>}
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
    <div className="bg-[var(--background)] rounded-xl px-3 py-2.5">
      <div className="text-[11.5px] text-gray-500">{label}</div>
      <div className={`text-xl font-bold ${tone ?? ""}`}>{value}</div>
    </div>
  );
}
