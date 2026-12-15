import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { ACCESS, type LeadStage } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { formatPhone } from "@/lib/phone";
import { dayKey } from "@/lib/activity";

// Daily leads report: for every day, how many leads came in, who on the sales
// team reached them (and how fast), and what happened to them. Click a day to
// see each lead. Data: crm_daily_report() (managers only).

type ReportRow = {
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
const RANGES = [7, 14, 30, 60];
const UNKNOWN = "غير مسجّل";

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

function fmtDay(k: string) {
  return new Date(`${k}T12:00:00Z`).toLocaleDateString("ar-EG-u-nu-latn", {
    timeZone: TZ,
    weekday: "long",
    day: "numeric",
    month: "numeric",
  });
}
function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("ar-EG-u-nu-latn", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
}
function fmtGap(ms: number | null) {
  if (ms == null || !Number.isFinite(ms)) return "—";
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} د`;
  const h = Math.round(min / 6) / 10;
  if (h < 24) return `${h} س`;
  return `${Math.round(h / 24)} يوم`;
}
function lastDays(n: number) {
  return Array.from({ length: n }, (_, i) => dayKey(new Date(Date.now() - i * 86400_000)));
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

export default async function DailyReportPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; day?: string; course?: string }>;
}) {
  const sp = await searchParams;
  await requireRole(ACCESS.daily);
  const days = RANGES.includes(Number(sp.days)) ? Number(sp.days) : 14;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("crm_daily_report", { p_days: days });
  const all = ((data ?? []) as ReportRow[]).map((r) => ({ ...r, handlers: r.handlers ?? [] }));
  const courses = [...new Set(all.map((r) => r.track).filter(Boolean) as string[])].sort();
  const rows = sp.course ? all.filter((r) => (r.track ?? "") === sp.course) : all;

  // Every day in the range, newest first (days with no leads show 0).
  const today = dayKey(new Date());
  const dayList = lastDays(days);
  const byDay = new Map<string, ReportRow[]>();
  for (const r of rows) {
    const k = dayKey(r.created_at);
    byDay.set(k, [...(byDay.get(k) ?? []), r]);
  }
  const selectedDay = sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : null;

  const totals = {
    leads: rows.length,
    reached: rows.filter((r) => r.first_contact_at).length,
    replied: rows.filter((r) => r.customer_msgs > 0).length,
    confirmed: rows.filter((r) => r.stage === "confirmed").length,
    lost: rows.filter((r) => r.stage === "lost").length,
    median: median(rows.map(gapOf).filter((x): x is number => x != null)),
  };
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

  const href = (p: Record<string, string | number | undefined>) => {
    const q = new URLSearchParams();
    const merged = { days, course: sp.course, day: selectedDay ?? undefined, ...p };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "") q.set(k, String(v));
    return `/daily?${q.toString()}`;
  };

  const detail = selectedDay ? (byDay.get(selectedDay) ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at)) : [];

  return (
    <div className="p-5 md:p-8 pb-24 flex flex-col gap-5" dir="rtl">
      <div className="flex flex-wrap justify-between items-end gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--navy)]">التقرير اليومي للِّيدز</h1>
          <p className="text-sm text-gray-500 mt-0.5">كل يوم: جه كام ليد، مين من السيلز رد عليهم وبعد قد إيه، وإيه اللي حصل معاهم</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
          {RANGES.map((n) => (
            <Link
              key={n}
              href={href({ days: n, day: undefined })}
              className={`h-8 px-3 rounded-full flex items-center ${n === days ? "bg-[var(--navy)] text-white" : "bg-white text-gray-700 shadow-sm"}`}
            >
              آخر {n} يوم
            </Link>
          ))}
          {courses.length > 1 && (
            <span className="flex gap-1.5 flex-wrap">
              <Link
                href={href({ course: undefined })}
                className={`h-8 px-3 rounded-full flex items-center ${!sp.course ? "bg-[var(--accent)] text-white" : "bg-white text-gray-700 shadow-sm"}`}
              >
                كل الكورسات
              </Link>
              {courses.map((c) => (
                <Link
                  key={c}
                  href={href({ course: c })}
                  className={`h-8 px-3 rounded-full flex items-center ${sp.course === c ? "bg-[var(--accent)] text-white" : "bg-white text-gray-700 shadow-sm"}`}
                  dir="auto"
                >
                  {c}
                </Link>
              ))}
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="bg-red-50 text-red-700 text-sm rounded-xl px-4 py-3">مقدرتش أجيب التقرير: {error.message}</div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <Stat label="ليدز جت" value={totals.leads} />
        <Stat label="السيلز وصلّهم" value={totals.reached} hint={pct(totals.reached, totals.leads)} />
        <Stat label="ما حدش وصلّهم" value={totals.leads - totals.reached} tone="text-[var(--danger)]" />
        <Stat label="العميل رد في الشات" value={totals.replied} hint={pct(totals.replied, totals.leads)} />
        <Stat label="اشتركوا" value={totals.confirmed} tone="text-[var(--success)]" hint={pct(totals.confirmed, totals.leads)} />
        <Stat label="متوسط أول تواصل" value={fmtGap(totals.median)} hint="الوسيط من وقت ما الليد جه" />
      </div>

      <div className="bg-white rounded-2xl shadow-sm overflow-x-auto">
        <table className="w-full text-[13px] min-w-[980px]">
          <thead className="text-[12px] text-gray-500 bg-gray-50/70">
            <tr className="text-right">
              <th className="px-4 py-3 font-semibold">اليوم</th>
              <th className="px-3 py-3 font-semibold">ليدز</th>
              <th className="px-3 py-3 font-semibold">اتواصلنا معاهم</th>
              <th className="px-3 py-3 font-semibold">ما حدش رد</th>
              <th className="px-3 py-3 font-semibold">أول تواصل (وسيط)</th>
              <th className="px-3 py-3 font-semibold">مين رد عليهم</th>
              <th className="px-3 py-3 font-semibold">إيه اللي حصل</th>
              <th className="px-3 py-3" />
            </tr>
          </thead>
          <tbody>
            {dayList.map((k) => {
              const list = byDay.get(k) ?? [];
              const reached = list.filter((r) => r.first_contact_at);
              const gap = median(list.map(gapOf).filter((x): x is number => x != null));
              const who = countBy(reached, (r) => r.first_contact_by || UNKNOWN);
              const stages = countBy(list, (r) => r.stage).sort(
                (a, b) => STAGE_ORDER.indexOf(a[0] as LeadStage) - STAGE_ORDER.indexOf(b[0] as LeadStage),
              );
              const active = selectedDay === k;
              return (
                <tr key={k} className={`border-t border-gray-100 align-top ${active ? "bg-[var(--accent-soft)]" : list.length ? "" : "text-gray-400"}`}>
                  <td className="px-4 py-3 whitespace-nowrap font-semibold">
                    {fmtDay(k)}
                    {k === today && <span className="ms-1.5 text-[11px] text-[var(--accent-text)]">النهارده</span>}
                  </td>
                  <td className="px-3 py-3 text-base font-bold">{list.length}</td>
                  <td className="px-3 py-3">
                    {reached.length}
                    {list.length > 0 && <span className="text-gray-400 text-[11.5px]"> · {pct(reached.length, list.length)}</span>}
                  </td>
                  <td className={`px-3 py-3 ${list.length - reached.length ? "text-[var(--danger)] font-semibold" : ""}`}>
                    {list.length - reached.length}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{fmtGap(gap)}</td>
                  <td className="px-3 py-3">
                    <span className="flex flex-wrap gap-1">
                      {who.map(([n, c]) => (
                        <span key={n} className={`rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${n === UNKNOWN ? "bg-gray-100 text-gray-500" : "bg-[var(--accent-soft)] text-[var(--accent-text)]"}`}>
                          {n} × {c}
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <span className="flex flex-wrap gap-1">
                      {stages.map(([s, c]) => (
                        <span key={s} className={`rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${STAGE_TONE[s as LeadStage]}`}>
                          {STAGE_AR[s as LeadStage] ?? s} {c}
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {list.length > 0 && (
                      <Link href={href({ day: active ? undefined : k })} className="text-[12.5px] font-semibold text-[#0B5CAD] hover:underline">
                        {active ? "إخفاء" : "التفاصيل ←"}
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selectedDay && (
        <div className="bg-white rounded-2xl shadow-sm overflow-x-auto" id="details">
          <div className="px-4 pt-4 pb-2 flex flex-wrap items-baseline gap-2">
            <h2 className="text-base font-bold text-[var(--navy)]">ليدز {fmtDay(selectedDay)}</h2>
            <span className="text-[12.5px] text-gray-500">{detail.length} ليد</span>
          </div>
          <table className="w-full text-[13px] min-w-[1000px]">
            <thead className="text-[12px] text-gray-500 bg-gray-50/70">
              <tr className="text-right">
                <th className="px-4 py-2.5 font-semibold">العميل</th>
                <th className="px-3 py-2.5 font-semibold">الكورس</th>
                <th className="px-3 py-2.5 font-semibold">جه الساعة</th>
                <th className="px-3 py-2.5 font-semibold">أول رد من السيلز</th>
                <th className="px-3 py-2.5 font-semibold">اتعامل معاه</th>
                <th className="px-3 py-2.5 font-semibold">التواصل</th>
                <th className="px-3 py-2.5 font-semibold">العميل رد؟</th>
                <th className="px-3 py-2.5 font-semibold">النتيجة</th>
              </tr>
            </thead>
            <tbody>
              {detail.map((r) => (
                <tr key={r.uid} className="border-t border-gray-100 align-top">
                  <td className="px-4 py-2.5">
                    <Link href={`/inbox?uid=${encodeURIComponent(r.uid)}`} className="font-semibold text-[var(--navy)] hover:underline" dir="auto">
                      {r.name || r.uid}
                    </Link>
                    {r.phone && (
                      <div className="text-[11.5px] text-gray-500" dir="ltr">
                        {formatPhone(r.phone)}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-gray-700" dir="auto">{r.track || "—"}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{fmtTime(r.created_at)}</td>
                  <td className="px-3 py-2.5">
                    {r.first_contact_at ? (
                      <>
                        <span className="font-semibold">{r.first_contact_by || UNKNOWN}</span>
                        <span className="text-gray-500"> · {r.first_contact_kind === "call" ? "📞 مكالمة" : "💬 رسالة"}</span>
                        <div className="text-[11.5px] text-gray-500">بعد {fmtGap(gapOf(r))}</div>
                      </>
                    ) : (
                      <span className="text-[var(--danger)] font-semibold">ما حدش رد لسه</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    {r.handlers.length ? r.handlers.join("، ") : r.assigned_agent_name ? <span className="text-gray-500">{r.assigned_agent_name} (متوزّع عليه)</span> : "—"}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-gray-700">
                    {r.sales_msgs} رسالة · {r.calls} مكالمة
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {r.customer_msgs > 0 ? <span className="text-[var(--success)] font-semibold">آه ({r.customer_msgs})</span> : <span className="text-gray-400">لأ</span>}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${STAGE_TONE[r.stage]}`}>{STAGE_AR[r.stage] ?? r.stage}</span>
                    {r.needs_followup && (
                      <div className="text-[11.5px] text-[#7A5200] mt-1">• {r.followup_reason || "يحتاج متابعة"}</div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-[11.5px] text-gray-400">
        &quot;اتواصلنا معاهم&quot; = حد من السيلز بعت رسالة واتساب أو سجّل مكالمة (نورهان الـ AI والملاحظات الداخلية مش محسوبين).
        &quot;{UNKNOWN}&quot; = رسايل قديمة اتبعتت قبل ما الـ CRM يسجّل اسم اللي بعت.
      </p>
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: number | string; hint?: string; tone?: string }) {
  return (
    <div className="bg-white rounded-2xl shadow-sm p-4">
      <div className="text-xs text-gray-500">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${tone ?? ""}`}>{value}</div>
      {hint && <div className="text-[11px] mt-1 text-gray-500">{hint}</div>}
    </div>
  );
}
