import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { ACCESS, type Role } from "@/lib/types";
import { SessionLinks } from "@/components/SessionLinks";
import { createClient } from "@/lib/supabase/server";
import { COURSES, sEnd, sStart, type Course, type Session } from "@/lib/sessions";

// Session schedules for the running courses: date, topic, instructor and
// whether each session is done, tonight, or coming up. Data: src/lib/sessions.ts.

const TZ = "Africa/Cairo";
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const MONTHS_EN = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

const DAYS_EN = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const DAYS_AR = ["الحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
const dow = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
function addDays(d: string, n: number) {
  return new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
}
// Weeks run Saturday → Friday.
const weekStart = (d: string) => addDays(d, -((dow(d) + 1) % 7));
const dm = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;

type LinkRow = { course_id: string; session_n: number; material_url: string | null; feedback_url: string | null };
type Status = "done" | "live" | "today" | "next" | "upcoming";

// Cairo "now" as date + minutes since midnight.
function cairoNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
function fmt12(hhmm: string) {
  const h = Number(hhmm.slice(0, 2));
  const m = hhmm.slice(3, 5);
  return `${h % 12 || 12}${m === "00" ? "" : `:${m}`}`;
}
// "من 6 لـ 9 بالليل" / "من 2 الظهر لـ 6 بالليل" / "الساعة 6 بالليل" (no end time known)
const range = (c: Course) =>
  c.end
    ? `من ${fmt12(c.start)}${toMin(c.start) < 17 * 60 ? " الظهر" : ""} لـ ${fmt12(c.end)} بالليل`
    : `الساعة ${fmt12(c.start)} بالليل`;
// "6–10 PM" for one session, or "6 PM" when only the start is known.
function timeText(c: Course, s: Session) {
  const st = sStart(c, s);
  const en = sEnd(c, s);
  return en && en !== st ? `${fmt12(st)}–${fmt12(en)} PM` : `${fmt12(st)} PM`;
}
const cardLabel = (s: Session) => s.label ?? `SESSION ${String(s.n).padStart(2, "0")}`;
const calLabel = (s: Session) => s.short ?? `محاضرة ${s.n}`;
function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400_000);
}

function statuses(course: Course, now: { date: string; minutes: number }): Status[] {
  let nextGiven = false;
  return course.sessions.map((s) => {
    const start = toMin(sStart(course, s));
    const endT = sEnd(course, s);
    // No end time known: treat it as an hour long.
    const end = endT && endT !== sStart(course, s) ? toMin(endT) : start + 60;
    if (s.date < now.date || (s.date === now.date && now.minutes >= end)) return "done";
    if (s.date === now.date) return now.minutes >= start ? "live" : "today";
    if (!nextGiven) {
      nextGiven = true;
      return "next";
    }
    return "upcoming";
  });
}

export default async function SessionsPage({ searchParams }: { searchParams: Promise<{ month?: string; day?: string }> }) {
  const session = await requireRole(ACCESS.sessions);
  const canEdit = (ACCESS.sessionLinks as Role[]).includes(session.role);
  const supabase = await createClient();
  const { data: linkRows } = await supabase.rpc("crm_session_links");
  const links = new Map<string, LinkRow>(((linkRows ?? []) as LinkRow[]).map((l) => [`${l.course_id}:${l.session_n}`, l]));
  const now = cairoNow();
  const sp = await searchParams;
  const all = COURSES.flatMap((c) => c.sessions.map((s) => s.date)).sort();
  // Default day: today if it has a lecture, else the next lecture day.
  const defDay = all.find((d) => d >= now.date) ?? now.date;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? sp.day! : defDay;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : day.slice(0, 7);

  return (
    <div className="p-5 md:p-8 pb-24 flex flex-col gap-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--navy)]">مواعيد المحاضرات</h1>
          <p className="text-sm text-gray-500 mt-0.5">كل كورس شغّال: التاريخ، الموضوع، مين بيشرح، وإيه اللي خلص</p>
        </div>
        <a
          href="/schedule/NeoAI-Lectures-Schedule.pdf"
          target="_blank"
          rel="noopener"
          className="h-11 px-5 rounded-full bg-[var(--accent)] text-white text-[14px] font-bold flex items-center gap-2"
        >
          جدول المحاضرات PDF
        </a>
      </div>

      <LecturesCalendar now={now} month={month} day={day} />

      <h2 className="text-lg font-bold text-[var(--navy)] mt-2">مواعيد كل راوند</h2>

      {COURSES.map((course) => {
        const st = statuses(course, now);
        const done = st.filter((x) => x === "done").length;
        const first = course.sessions[0];
        const last = course.sessions[course.sessions.length - 1];
        const focusIdx = st.findIndex((x) => x === "live" || x === "today" || x === "next");
        const focus = focusIdx >= 0 ? course.sessions[focusIdx] : null;
        const pct = Math.round((done / course.sessions.length) * 100);

        return (
          <section key={course.id} id={course.id} className="flex flex-col gap-4 scroll-mt-4">
            {/* Course header */}
            <div className="bg-[var(--navy)] text-white rounded-[28px] p-5 md:p-7 border-t-4 border-[var(--accent)]">
              <div className="text-[11px] md:text-[12px] font-bold tracking-[0.2em] text-[var(--accent)]" dir="ltr">
                {course.name.toUpperCase()}{course.round ? ` · ${course.round}` : ""} · SCHEDULE
              </div>
              <h2 className="mt-2 text-[24px] md:text-[34px] font-extrabold leading-tight" dir="ltr">
                {course.tagline.split(".")[0]}. <span className="text-[var(--accent)]">{course.tagline.split(".").slice(1).join(".").trim()}</span>
              </h2>
              <p className="mt-2 text-[13px] md:text-[14px] text-white/70">
                {course.sessions.length === 1 ? (
                  <>لايف يوم {course.weekday} {last.date.slice(0, 4)} {range(course)}</>
                ) : (
                  <>
                    محاضرة لايف كل {course.weekday} {range(course)} · من {Number(first.date.slice(8))}{" "}
                    {MONTHS[Number(first.date.slice(5, 7)) - 1]} لـ {Number(last.date.slice(8))} {MONTHS[Number(last.date.slice(5, 7)) - 1]}{" "}
                    {last.date.slice(0, 4)}
                  </>
                )}
              </p>
              {course.scheduleNote && <p className="mt-1 text-[13px] md:text-[14px] text-white/70">{course.scheduleNote}</p>}
              {course.topics && (
                <div className="mt-3 flex flex-wrap gap-1.5" dir="ltr">
                  {course.topics.map((t) => (
                    <span key={t} className="rounded-full bg-white/10 px-2.5 py-0.5 text-[12px] font-semibold">{t}</span>
                  ))}
                </div>
              )}

              <div className="mt-4 flex flex-col md:flex-row md:items-center gap-3">
                <div className="flex-1">
                  <div className="flex justify-between text-[12px] text-white/70 mb-1.5">
                    <span>
                      خلص {done} من {course.sessions.length} محاضرات
                    </span>
                    <span dir="ltr">{pct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-white/15 overflow-hidden">
                    <div className="h-full bg-[var(--accent)] rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                {focus && (
                  <div className="md:w-[340px] bg-white/10 rounded-2xl px-4 py-3">
                    <div className="text-[11.5px] font-bold text-[var(--accent)]">
                      {st[focusIdx] === "live"
                        ? "🔴 شغّالة دلوقتي"
                        : st[focusIdx] === "today"
                          ? "النهارده الساعة " + fmt12(sStart(course, focus!))
                          : `المحاضرة الجاية · بعد ${daysBetween(now.date, focus.date)} يوم`}
                    </div>
                    <div className="text-[14px] font-bold mt-0.5" dir="ltr">
                      {focus.label ?? `Session ${String(focus.n).padStart(2, "0")}`} · {focus.title}
                      {focus.proposed ? " · مقترح" : ""}
                    </div>
                    <div className="text-[12.5px] text-white/75 mt-0.5">
                      {focus.instructors.length ? focus.instructors.join(" و ") : "الإنستراكتور لسه ما اتحددش"}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Session cards */}
            <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" dir="ltr">
              {course.sessions.map((s, i) => (
                <SessionCard key={s.n} s={s} status={st[i]} course={course} links={links.get(`${course.id}:${s.n}`)} canEdit={canEdit} />
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

function SessionCard({ s, status, course, links, canEdit }: { s: Session; status: Status; course: Course; links?: LinkRow; canEdit: boolean }) {
  const hot = status === "live" || status === "today";
  const done = status === "done";
  const proposed = !!s.proposed && !done;
  const day = s.date.slice(8);
  const mon = MONTHS_EN[Number(s.date.slice(5, 7)) - 1];

  const badge =
    status === "done"
      ? { text: "خلصت ✓", cls: "bg-emerald-50 text-emerald-700" }
      : status === "live"
        ? { text: "🔴 شغّالة دلوقتي", cls: "bg-[var(--accent)] text-white" }
        : status === "today"
          ? { text: "النهارده", cls: "bg-[var(--accent)] text-white" }
          : status === "next"
            ? { text: "الجاية", cls: "bg-[var(--accent-soft)] text-[var(--accent-text)]" }
            : null;

  return (
    <li
      className={`rounded-[22px] bg-white shadow-sm flex overflow-hidden border-2 ${
        hot ? "border-[var(--accent)]" : proposed ? "border-dashed border-amber-300" : status === "next" ? "border-[var(--accent-soft-border)]" : "border-transparent"
      } ${done ? "opacity-75" : ""}`}
    >
      {/* Date block */}
      <div className={`w-[86px] shrink-0 flex flex-col items-center justify-center py-4 ${hot ? "bg-[var(--accent)] text-white" : "bg-[var(--navy)] text-white"}`} dir="ltr">
        <span className="text-[11px] font-bold tracking-[0.2em] opacity-80">{DAYS_EN[dow(s.date)]}</span>
        <span className="text-[34px] font-extrabold leading-none mt-1">{day}</span>
        <span className="text-[11px] font-semibold tracking-[0.12em] opacity-80 mt-1">
          {mon} {s.date.slice(0, 4)}
        </span>
      </div>

      <div className="flex-1 min-w-0 p-3.5 flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold tracking-[0.14em] text-[var(--accent-text)]" dir="ltr">
            {cardLabel(s)}
          </span>
          <span className="flex gap-1" dir="rtl">
            {badge && <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${badge.cls}`}>{badge.text}</span>}
            {proposed && <span className="rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap bg-amber-50 text-amber-700">مقترح · لسه متأكدش</span>}
          </span>
        </div>
        <h3 className="text-[15px] font-bold leading-snug text-[var(--navy)]">
          {s.title}
        </h3>
        <div className="mt-auto flex flex-col gap-1 pt-1" dir="rtl">
          <div className="flex flex-wrap gap-1">
            {s.instructors.length ? (
              s.instructors.map((p) => (
                <span key={p} className="rounded-full bg-[var(--background)] px-2 py-0.5 text-[12px] font-semibold text-gray-700">
                  👤 {p}
                </span>
              ))
            ) : (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[12px] font-semibold text-amber-700">⏳ الإنستراكتور لسه ما اتحددش</span>
            )}
          </div>
          <div className="text-[12px] text-gray-500 flex flex-wrap gap-x-2">
            <span dir="ltr">{timeText(course, s)}</span>
            {s.note && <span className="font-bold text-[var(--accent-text)]">· {s.note}</span>}
          </div>
          <SessionLinks courseId={course.id} n={s.n} material={links?.material_url ?? ""} feedback={links?.feedback_url ?? ""} canEdit={canEdit} />
        </div>
      </div>
    </li>
  );
}


// ── Month calendar (same look as the daily report calendar) ──
const WEEK = ["S", "S", "M", "T", "W", "T", "F"]; // Saturday first
const MONTHS_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const COLOR: Record<string, { dot: string; chip: string }> = {
  "ai-powered-marketing-lab": { dot: "bg-[var(--accent)]", chip: "bg-orange-100 text-orange-800" },
  "ai-powered-marketing-lab-r2": { dot: "bg-violet-500", chip: "bg-violet-100 text-violet-800" },
  "ai-powered-marketing-lab-r3": { dot: "bg-emerald-500", chip: "bg-emerald-100 text-emerald-800" },
  "ai-automation-lab": { dot: "bg-sky-500", chip: "bg-sky-100 text-sky-800" },
  "ai-automation-lab-r2": { dot: "bg-cyan-600", chip: "bg-cyan-100 text-cyan-900" },
  "claude-master-r2": { dot: "bg-fuchsia-500", chip: "bg-fuchsia-100 text-fuchsia-800" },
  "smarthinkerz-oman": { dot: "bg-teal-500", chip: "bg-teal-100 text-teal-800" },
  "smarthinkerz-talk": { dot: "bg-indigo-500", chip: "bg-indigo-100 text-indigo-800" },
};
const colorOf = (id: string) => COLOR[id] ?? { dot: "bg-gray-400", chip: "bg-gray-100 text-gray-700" };
// Course name inside a calendar cell.
const LABEL: Record<string, string> = {
  "ai-powered-marketing-lab": "ماركتينج 1",
  "ai-powered-marketing-lab-r2": "ماركتينج 2",
  "ai-powered-marketing-lab-r3": "ماركتينج 3",
  "ai-automation-lab": "أوتوميشن",
  "ai-automation-lab-r2": "أوتوميشن 2",
  "claude-master-r2": "كلود 2",
  "smarthinkerz-oman": "عمان",
  "smarthinkerz-talk": "SmarThinkerz",
};
const label = (c: Course) => LABEL[c.id] ?? c.short;

function shiftMonth(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

function LecturesCalendar({ now, month, day }: { now: { date: string; minutes: number }; month: string; day: string }) {
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`;
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(`${first}T12:00:00Z`).getUTCDay() + 1) % 7; // Saturday-first offset
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  while (cells.length % 7) cells.push(null);

  const byDay = new Map<string, { course: Course; s: Session }[]>();
  for (const course of COURSES) for (const s of course.sessions) byDay.set(s.date, [...(byDay.get(s.date) ?? []), { course, s }]);
  const monthCount = [...byDay.entries()].filter(([d]) => d.startsWith(month)).reduce((a, [, l]) => a + l.length, 0);
  const href = (p: { month: string; day?: string }) => `/sessions?month=${p.month}${p.day ? `&day=${p.day}` : ""}`;
  const picked = byDay.get(day) ?? [];
  const dayName = `${DAYS_AR[new Date(`${day}T12:00:00Z`).getUTCDay()]} ${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;

  return (
    <section className="flex flex-col gap-4">
      <div className="bg-white rounded-[28px] overflow-hidden shadow-sm">
        <div className="bg-[var(--navy)] text-white">
          <div className="flex items-center justify-between px-5 pt-5" dir="ltr">
            <Link href={href({ month: shiftMonth(month, -1) })} scroll={false} className="h-10 pl-3 pr-4 rounded-full bg-white/15 hover:bg-white/25 flex items-center gap-1.5 text-[15px] font-semibold">
              <span className="text-lg leading-none">‹</span> {MONTHS_FULL[(m + 10) % 12].slice(0, 3)}
            </Link>
            <div className="text-[12px] text-white/70 text-center" dir="rtl">
              مواعيد المحاضرات
              <div className="text-white font-semibold">{monthCount} محاضرة الشهر ده</div>
            </div>
            <div className="flex gap-2">
              <Link href={href({ month: now.date.slice(0, 7), day: now.date })} scroll={false} className="h-10 px-4 rounded-full bg-white text-[var(--navy)] flex items-center text-[15px] font-semibold">
                Today
              </Link>
              <Link href={href({ month: shiftMonth(month, 1) })} scroll={false} className="h-10 pl-4 pr-3 rounded-full bg-white/15 hover:bg-white/25 flex items-center gap-1.5 text-[15px] font-semibold">
                {MONTHS_FULL[m % 12].slice(0, 3)} <span className="text-lg leading-none">›</span>
              </Link>
            </div>
          </div>
          <h2 className="px-5 pt-4 pb-5 text-[34px] md:text-[40px] font-bold tracking-tight leading-none" dir="ltr">
            {MONTHS_FULL[m - 1]} <span className="text-white/55 font-semibold text-[22px]">{y}</span>
          </h2>
        </div>

        <div className="grid grid-cols-7 text-center text-[12px] font-semibold pt-3 pb-2 border-b border-gray-100" dir="ltr">
          {WEEK.map((w, i) => (
            <div key={i} className="text-gray-600">{w}</div>
          ))}
        </div>

        <div className="grid grid-cols-7" dir="ltr">
          {cells.map((k, i) => {
            if (!k) return <div key={i} className="h-[104px] md:h-[124px] border-b border-gray-100" />;
            const list = byDay.get(k) ?? [];
            const isToday = k === now.date;
            const isSel = k === day;
            const past = k < now.date;
            return (
              <Link
                key={k}
                href={href({ month, day: k })}
                scroll={false}
                className={`min-h-[112px] md:min-h-[136px] pb-1.5 border-b border-gray-100 flex flex-col items-center justify-start pt-2 gap-1 ${isSel ? "bg-[var(--accent-soft)]/50" : ""}`}
              >
                <span
                  className={`w-10 h-10 md:w-11 md:h-11 rounded-full flex items-center justify-center text-[20px] md:text-[22px] font-semibold ${
                    isToday ? "bg-[var(--accent)] text-white" : isSel ? "ring-2 ring-[var(--accent)] text-[var(--accent-text)]" : list.length ? "text-[var(--foreground)]" : "text-gray-400"
                  }`}
                >
                  {Number(k.slice(8))}
                </span>
                {list.map(({ course, s }) => (
                  <span
                    key={course.id}
                    dir="rtl"
                    className={`w-[94%] rounded-lg px-1 py-0.5 text-center leading-tight ${colorOf(course.id).chip} ${past ? "opacity-50" : ""} ${s.proposed ? "border border-dashed border-current" : ""}`}
                  >
                    <span className="block text-[10px] md:text-[13px] font-extrabold">{label(course)}</span>
                    <span className="block text-[9.5px] md:text-[12px] font-semibold">
                      {calLabel(s)}
                      {s.proposed && " ؟"}
                      <span className="hidden md:inline"> · <span dir="ltr">{timeText(course, s).replace(" PM", "")}</span></span>
                    </span>
                  </span>
                ))}
              </Link>
            );
          })}
        </div>

        <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 px-5 py-3 text-[13px] text-gray-700 border-t border-gray-100" dir="rtl">
          {COURSES.map((c) => (
            <span key={c.id} className="flex items-center gap-1.5">
              <span className={`whitespace-nowrap rounded-md px-1.5 text-[12px] font-extrabold ${colorOf(c.id).chip}`}>{label(c)}</span>
              <span>
                {c.sessions.length === 1 ? "" : "كل "}{c.weekday} {range(c)}
              </span>
            </span>
          ))}
          <span className="flex items-center gap-1.5 text-amber-700">
            <span className="rounded-md px-1.5 text-[12px] font-extrabold border border-dashed border-amber-500">؟</span>
            ميعاد مقترح لسه متأكدش
          </span>
        </div>
      </div>

      {/* Selected day */}
      <div className="bg-white rounded-[28px] p-4 md:p-5 shadow-sm flex flex-col gap-3">
        <h3 className="text-[20px] font-bold text-[var(--navy)]">{dayName}</h3>
        {picked.length === 0 ? (
          <p className="text-sm text-gray-500">مفيش محاضرات اليوم ده</p>
        ) : (
          picked.map(({ course, s }) => (
            <div key={course.id} className="flex items-start gap-3 rounded-2xl bg-[var(--background)] px-3.5 py-3">
              <span className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${colorOf(course.id).dot}`} />
              <div className="flex-1 min-w-0">
                <div className="text-[12.5px] font-bold text-gray-500">
                  {course.short} · {calLabel(s)} · <span dir="ltr">{timeText(course, s)}</span>
                  {s.proposed && <span className="text-amber-700"> · مقترح، لسه متأكدش</span>}
                </div>
                <div className="text-[15px] font-bold text-[var(--navy)]" dir="ltr" style={{ textAlign: "right" }}>{s.title}</div>
                <div className="text-[13px] text-gray-700 mt-0.5">
                  👤 {s.instructors.length ? s.instructors.join(" و ") : <span className="text-amber-700">الإنستراكتور لسه ما اتحددش</span>}
                  {s.note && <span className="font-bold text-[var(--accent-text)]"> · {s.note}</span>}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
