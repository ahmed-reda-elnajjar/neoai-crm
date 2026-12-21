import { requireRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { COURSES, type Course, type Session } from "@/lib/sessions";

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
function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400_000);
}

function statuses(course: Course, now: { date: string; minutes: number }): Status[] {
  const start = toMin(course.start);
  const end = toMin(course.end);
  let nextGiven = false;
  return course.sessions.map((s) => {
    if (s.date < now.date || (s.date === now.date && now.minutes >= end)) return "done";
    if (s.date === now.date) return now.minutes >= start ? "live" : "today";
    if (!nextGiven) {
      nextGiven = true;
      return "next";
    }
    return "upcoming";
  });
}

export default async function SessionsPage() {
  await requireRole(ACCESS.sessions);
  const now = cairoNow();

  return (
    <div className="p-5 md:p-8 pb-24 flex flex-col gap-6" dir="rtl">
      <div>
        <h1 className="text-xl font-bold text-[var(--navy)]">مواعيد المحاضرات</h1>
        <p className="text-sm text-gray-500 mt-0.5">كل كورس شغّال: التاريخ، الموضوع، مين بيشرح، وإيه اللي خلص</p>
      </div>

      <WeeklySchedule now={now} />

      <h2 className="text-lg font-bold text-[var(--navy)] mt-2">تفاصيل كل كورس</h2>

      {COURSES.map((course) => {
        const st = statuses(course, now);
        const done = st.filter((x) => x === "done").length;
        const first = course.sessions[0];
        const last = course.sessions[course.sessions.length - 1];
        const focusIdx = st.findIndex((x) => x === "live" || x === "today" || x === "next");
        const focus = focusIdx >= 0 ? course.sessions[focusIdx] : null;
        const pct = Math.round((done / course.sessions.length) * 100);

        return (
          <section key={course.id} className="flex flex-col gap-4">
            {/* Course header */}
            <div className="bg-[var(--navy)] text-white rounded-[28px] p-5 md:p-7 border-t-4 border-[var(--accent)]">
              <div className="text-[11px] md:text-[12px] font-bold tracking-[0.2em] text-[var(--accent)]" dir="ltr">
                {course.name.toUpperCase()}{course.round ? ` · ${course.round}` : ""} · SCHEDULE
              </div>
              <h2 className="mt-2 text-[24px] md:text-[34px] font-extrabold leading-tight" dir="ltr">
                {course.tagline.split(".")[0]}. <span className="text-[var(--accent)]">{course.tagline.split(".").slice(1).join(".").trim()}</span>
              </h2>
              <p className="mt-2 text-[13px] md:text-[14px] text-white/70">
                محاضرة لايف كل {course.weekday} من {fmt12(course.start)} لـ {fmt12(course.end)} بالليل · من {Number(first.date.slice(8))}{" "}
                {MONTHS[Number(first.date.slice(5, 7)) - 1]} لـ {Number(last.date.slice(8))} {MONTHS[Number(last.date.slice(5, 7)) - 1]}{" "}
                {last.date.slice(0, 4)}
              </p>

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
                          ? "النهارده الساعة " + fmt12(course.start)
                          : `المحاضرة الجاية · بعد ${daysBetween(now.date, focus.date)} يوم`}
                    </div>
                    <div className="text-[14px] font-bold mt-0.5" dir="ltr">
                      Session {String(focus.n).padStart(2, "0")} · {focus.title}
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
                <SessionCard key={s.n} s={s} status={st[i]} course={course} />
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

function SessionCard({ s, status, course }: { s: Session; status: Status; course: Course }) {
  const hot = status === "live" || status === "today";
  const done = status === "done";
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
        hot ? "border-[var(--accent)]" : status === "next" ? "border-[var(--accent-soft-border)]" : "border-transparent"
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
            SESSION {String(s.n).padStart(2, "0")}
          </span>
          {badge && <span dir="rtl" className={`rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${badge.cls}`}>{badge.text}</span>}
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
            <span dir="ltr">
              {fmt12(course.start)}–{fmt12(course.end)} PM
            </span>
            {s.note && <span className="font-bold text-[var(--accent-text)]">· {s.note}</span>}
          </div>
        </div>
      </div>
    </li>
  );
}

// Every course's sessions grouped week by week (Sat → Fri), so the whole team
// sees at a glance what runs each week.
function WeeklySchedule({ now }: { now: { date: string; minutes: number } }) {
  type Row = { course: Course; s: Session; status: Status };
  const rows: Row[] = COURSES.flatMap((course) => {
    const st = statuses(course, now);
    return course.sessions.map((s, i) => ({ course, s, status: st[i] }));
  }).sort((a, b) => (a.s.date === b.s.date ? a.course.start.localeCompare(b.course.start) : a.s.date.localeCompare(b.s.date)));

  const weeks = new Map<string, Row[]>();
  for (const r of rows) {
    const k = weekStart(r.s.date);
    if (!weeks.has(k)) weeks.set(k, []);
    weeks.get(k)!.push(r);
  }
  const thisWeek = weekStart(now.date);
  const nextWeek = addDays(thisWeek, 7);

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-bold text-[var(--navy)]">جدول الأسابيع</h2>
        <p className="text-sm text-gray-500 mt-0.5">كل أسبوع (من السبت للجمعة) فيه إيه من كل الكورسات</p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {[...weeks.entries()].map(([ws, list], wi) => {
          const past = ws < thisWeek;
          const current = ws === thisWeek;
          return (
            <div
              key={ws}
              className={`rounded-[22px] bg-white shadow-sm overflow-hidden border-2 ${current ? "border-[var(--accent)]" : "border-transparent"} ${past ? "opacity-60" : ""}`}
            >
              <div className={`px-4 py-2.5 flex items-center justify-between gap-2 ${current ? "bg-[var(--accent)] text-white" : "bg-[var(--navy)] text-white"}`}>
                <span className="font-bold text-[14px]">
                  الأسبوع {wi + 1} · من {dm(ws)} لـ {dm(addDays(ws, 6))}
                </span>
                <span className="text-[11.5px] font-bold whitespace-nowrap">
                  {current ? "الأسبوع ده" : ws === nextWeek ? "الأسبوع الجاي" : past ? "خلص ✓" : `${list.length} محاضرات`}
                </span>
              </div>
              <ul className="divide-y divide-gray-100">
                {list.map(({ course, s, status }) => (
                  <li key={course.id + s.n} className={`px-4 py-2.5 flex gap-3 items-start ${status === "live" || status === "today" ? "bg-[var(--accent-soft)]" : ""}`}>
                    <div className="w-[62px] shrink-0 text-center">
                      <div className="text-[12px] font-bold text-[var(--accent-text)]">{DAYS_AR[dow(s.date)]}</div>
                      <div className="text-[13px] font-extrabold text-[var(--navy)]">{dm(s.date)}</div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[11.5px] font-bold text-gray-500" dir="ltr" style={{ textAlign: "right" }}>
                        {course.name}{course.round ? ` · ${course.round}` : ""} · S{String(s.n).padStart(2, "0")}
                      </div>
                      <div className="text-[14px] font-bold text-[var(--navy)] leading-snug" dir="ltr" style={{ textAlign: "right" }}>
                        {s.title}
                      </div>
                      <div className="text-[12px] text-gray-600 mt-0.5 flex flex-wrap gap-x-2">
                        <span>{s.instructors.length ? "👤 " + s.instructors.join(" و ") : "⏳ الإنستراكتور لسه ما اتحددش"}</span>
                        <span dir="ltr">
                          {fmt12(course.start)}–{fmt12(course.end)} PM
                        </span>
                        {status === "done" && <span className="text-emerald-700 font-bold">خلصت ✓</span>}
                        {(status === "live" || status === "today") && <span className="text-[var(--accent-text)] font-bold">النهارده</span>}
                        {s.note && <span className="font-bold text-[var(--accent-text)]">{s.note}</span>}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
