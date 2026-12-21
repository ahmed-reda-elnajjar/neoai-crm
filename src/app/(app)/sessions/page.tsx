import { requireRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { COURSES, type Course, type Session } from "@/lib/sessions";

// Simple week-by-week schedule of every running course. Data: src/lib/sessions.ts.

const TZ = "Africa/Cairo";
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const DAYS_AR = ["الحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
const COLORS: Record<string, string> = {
  "ai-powered-marketing-lab": "bg-orange-100 text-orange-800",
  "ai-powered-marketing-lab-r2": "bg-amber-100 text-amber-800",
  "ai-automation-lab": "bg-sky-100 text-sky-800",
};

const dow = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const weekStart = (d: string) => addDays(d, -((dow(d) + 1) % 7)); // weeks run Sat → Fri
const dm = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const h12 = (hhmm: string) => String(Number(hhmm.slice(0, 2)) % 12 || 12);

function cairoToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export default async function SessionsPage() {
  await requireRole(ACCESS.sessions);
  const today = cairoToday();
  const thisWeek = weekStart(today);

  type Row = { course: Course; s: Session };
  const rows: Row[] = COURSES.flatMap((course) => course.sessions.map((s) => ({ course, s }))).sort((a, b) =>
    a.s.date.localeCompare(b.s.date),
  );
  const weeks = new Map<string, Row[]>();
  for (const r of rows) {
    const k = weekStart(r.s.date);
    if (!weeks.has(k)) weeks.set(k, []);
    weeks.get(k)!.push(r);
  }
  // Only this week and the coming ones.
  const shown = [...weeks.entries()].filter(([ws]) => ws >= thisWeek);

  return (
    <div className="p-5 md:p-8 pb-24 flex flex-col gap-4 max-w-3xl" dir="rtl">
      <div>
        <h1 className="text-xl font-bold text-[var(--navy)]">مواعيد المحاضرات</h1>
        <div className="mt-2 flex flex-wrap gap-2 text-[12.5px]">
          {COURSES.map((c) => (
            <span key={c.id} className={`rounded-full px-2.5 py-0.5 font-bold ${COLORS[c.id] ?? "bg-gray-100"}`}>
              {c.short}: كل {c.weekday} {h12(c.start)}–{h12(c.end)}م
            </span>
          ))}
        </div>
      </div>

      {shown.map(([ws, list]) => {
        const current = ws === thisWeek;
        return (
          <section key={ws} className={`rounded-2xl bg-white shadow-sm overflow-hidden border-2 ${current ? "border-[var(--accent)]" : "border-transparent"}`}>
            <div className={`px-4 py-2 text-[14px] font-bold text-white ${current ? "bg-[var(--accent)]" : "bg-[var(--navy)]"}`}>
              {current ? "الأسبوع ده" : `أسبوع ${dm(ws)}`} · من {dm(ws)} لـ {dm(addDays(ws, 6))}
            </div>
            <ul className="divide-y divide-gray-100">
              {list.map(({ course, s }) => {
                const past = s.date < today;
                return (
                  <li key={course.id + s.n} className={`px-4 py-2.5 flex items-start gap-3 ${past ? "opacity-50" : ""} ${s.date === today ? "bg-[var(--accent-soft)]" : ""}`}>
                    <div className="w-[70px] shrink-0 leading-tight">
                      <div className="text-[13px] font-bold text-[var(--navy)]">{DAYS_AR[dow(s.date)]}</div>
                      <div className="text-[12px] text-gray-500">{dm(s.date)}</div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-bold ${COLORS[course.id] ?? "bg-gray-100"}`}>
                          {course.short} · محاضرة {s.n}
                        </span>
                        {s.note && <span className="text-[11.5px] font-bold text-[var(--accent-text)]">{s.note}</span>}
                        {past && <span className="text-[11.5px] text-emerald-700 font-bold">خلصت ✓</span>}
                        {s.date === today && <span className="text-[11.5px] text-[var(--accent-text)] font-bold">النهارده</span>}
                      </div>
                      <div className="text-[14px] font-semibold text-[var(--navy)] mt-0.5" dir="ltr" style={{ textAlign: "right" }}>
                        {s.title}
                      </div>
                      <div className="text-[12.5px] text-gray-600 mt-0.5">
                        👤 {s.instructors.length ? s.instructors.join(" و ") : <span className="text-amber-700">الإنستراكتور لسه ما اتحددش</span>}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
