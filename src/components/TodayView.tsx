"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { dayKey } from "@/lib/activity";
import { formatPhone } from "@/lib/phone";
import {
  buildPlan,
  buildTasks,
  cairoAt,
  isLate,
  isPast,
  KINDS,
  MIN_WEEK_CALLS,
  minutesLate,
  nextTask,
  nextTry,
  OUTCOMES,
  REVIVE_DAYS,
  soonPresets,
  reviveDates,
  TRY_DAYS,
  WEEK_TRIES,
  timePresets,
  type Kind,
  type Outcome,
  type Group,
  type PlanRow,
  type Task,
  type WorkItem,
} from "@/lib/today";
import { isTraining, nextTarget, rampOf, STEP_STARTS, stepOn, trainingOf } from "@/lib/targets";
import { TodayChat } from "@/components/TodayChat";
import { askToNotify, ReminderBell } from "@/components/ReminderBell";
import { Due, hour, LABEL, shortDay, span, TONE, useNow, weekdayOf, when } from "@/components/todayUi";

type Local = { at: string; next: string | null; missed: boolean; reminder?: boolean };

// Until plans are saved in the database, the first plan of the day is kept in this browser,
// so the times don't move when the page reloads.
const cache = new Map<string, PlanRow[]>();
function browserPlan(day: string, g: Group): PlanRow[] {
  const key = `today-plan-v3:${day}:${g.id}:${g.target}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let plan: PlanRow[] | null = null;
  try {
    plan = JSON.parse(localStorage.getItem(key) ?? "null") as PlanRow[] | null;
  } catch {}
  if (!plan) {
    plan = buildPlan(g.items, new Date(), g.target);
    try {
      localStorage.setItem(key, JSON.stringify(plan));
    } catch {}
  }
  cache.set(key, plan);
  return plan;
}

const remindsLater = (iso: string) => dayKey(iso) > dayKey(new Date());

// Show an outcome at once, before the server's next answer includes it.
function withLocal(i: WorkItem, l: Local | undefined): WorkItem {
  if (l?.reminder) return { ...i, dueAt: l.next, kind: i.urgent && !remindsLater(l.next!) ? i.kind : null, urgent: i.urgent && !remindsLater(l.next!) };
  if (!l || (i.lastTouch && Date.parse(i.lastTouch) >= Date.parse(l.at) - 5000)) return i;
  return {
    ...i,
    kind: null,
    urgent: false,
    waitingSince: null,
    lastTouch: l.at,
    firstTouchToday: i.firstTouchToday ?? l.at,
    dueAt: l.next,
    triesToday: i.triesToday + 1,
    attempts: i.attempts + 1,
    weekCalls: i.weekCalls + 1,
    streak: l.missed ? i.streak + 1 : 0,
    streakDay: l.missed ? (i.streakDay ?? l.at.slice(0, 10)) : null,
  };
}

export function TodayView({
  groups,
  isManager,
  selected,
  openUid,
  orphans,
  day,
  dayOff,
  trial,
  canSend,
}: {
  groups: Group[];
  isManager: boolean;
  selected: string | null;
  openUid?: string; // come back from the inbox to this customer
  orphans: number;
  day: string;
  dayOff: boolean;
  trial: boolean;
  canSend: boolean;
}) {
  const router = useRouter();
  const now = useNow();
  const [local, setLocal] = useState<Record<string, Local>>({});
  const [picked, setPicked] = useState<string | null>(null);
  const [backTo, setBackTo] = useState(openUid);
  const [filter, setFilter] = useState<Kind | "late" | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // New chats show up by themselves.
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 60_000);
    return () => clearInterval(timer);
  }, [router]);

  const boards = useMemo(() => {
    if (!now) return [];
    return groups.map((g) => {
      const items = g.items.map((i) => withLocal(i, local[i.key]));
      const plan = dayOff ? [] : (g.plan ?? browserPlan(day, g));
      const tasks = buildTasks(plan, items, new Date(now));
      const inPlan = new Set(plan.map((p) => p.key));
      return {
        ...g,
        tasks,
        worked: tasks.filter((t) => t.done).length,
        late: tasks.filter((t) => !t.done && !t.moved && isLate(t, now)).length,
        waiting: items.filter((i) => i.kind && !inPlan.has(i.key) && !tasks.some((t) => t.item.key === i.key)).length,
      };
    });
  }, [groups, local, now, day, dayOff]);

  const board = boards.find((b) => b.id === selected);
  const late = board ? board.late : boards.reduce((n, b) => n + b.late, 0);
  useEffect(() => {
    const before = document.title;
    if (late) document.title = `(${late} متأخر) شغلي النهارده`;
    return () => {
      document.title = before;
    };
  }, [late]);

  const title = isManager ? (board ? `شغل ${board.name} النهارده` : "شغل الفريق النهارده") : "شغلي النهارده";
  const tasks = board?.tasks ?? [];
  const open = tasks.filter((t) => !t.done && !t.moved);
  const moved = tasks.filter((t) => t.moved);
  const done = tasks.filter((t) => t.done);
  const current = open.find((t) => t.id === picked) ?? (backTo && !picked ? open.find((t) => t.item.uids.includes(backTo)) : undefined) ?? nextTask(tasks, now);
  const match = (t: Task) => !filter || (filter === "late" ? isLate(t, now) : t.kind === filter);

  function finish(task: Task, message: string, next: Date | null, missed: boolean, reminder = false) {
    setLocal((l) => ({ ...l, [task.item.key]: { at: new Date().toISOString(), next: next?.toISOString() ?? null, missed, reminder } }));
    setPicked(null);
    setBackTo(undefined);
    setToast(`${task.item.name}: ${message}`);
    if (!trial) router.refresh();
  }

  return (
    <div dir="rtl" className="p-5 md:p-8 flex flex-col gap-5 max-w-[1240px]">
      <div className="flex flex-wrap justify-between items-end gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--navy)]">{title}</h1>
          <p className="text-sm text-gray-600 mt-0.5">
            {board || !isManager ? "امشي بالترتيب. كل عميل ليه ساعة، واللي مستني رد قبل أي حد." : "اختار سيلز عشان تشوف خطته بالساعة."}
          </p>
        </div>
        {isManager && (
          <select
            aria-label="اختار السيلز"
            value={selected ?? ""}
            onChange={(e) => {
              setPicked(null);
              setBackTo(undefined);
              setFilter(null);
              router.push(e.target.value ? `/today?agent=${e.target.value}` : "/today");
            }}
            className="px-3 py-2.5 border border-gray-200 bg-white rounded-lg text-sm"
          >
            <option value="">كل الفريق</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {trial && (
        <div className="rounded-xl border border-[var(--accent-soft-border)] bg-[var(--accent-soft)] text-[var(--accent-text)] px-4 py-2.5 text-[13px] font-semibold">
          نسخة تجربة: العملاء حقيقيين، لكن النتايج مش بتتحفظ والرسايل من الصفحة دي مش بتتبعت. باقي صفحات الـ CRM شغالة بجد.
        </div>
      )}
      {dayOff && <div className="rounded-xl bg-white px-4 py-3 text-sm font-semibold">النهارده الجمعة إجازة. بيظهر هنا بس اللي مستني رد.</div>}

      {!now && <div className="bg-white rounded-2xl p-8 text-center text-sm text-gray-600">بيجهز خطة النهارده…</div>}

      {now > 0 && !board && <TeamBoard day={day} boards={boards} now={now} orphans={orphans} />}

      {board && (
        <>
          <ReminderBell tasks={tasks} now={now} onOpen={(t) => setPicked(t.id)} />
          <Progress
            name={board.name}
            target={board.target}
            day={day}
            worked={board.worked}
            total={tasks.length - moved.length}
            moved={moved.length}
            late={board.late}
            waiting={board.waiting}
          />
          <Split tasks={tasks} filter={filter} onFilter={setFilter} />

          <div aria-live="polite" className={toast ? "rounded-xl bg-emerald-50 text-emerald-800 px-4 py-2.5 text-[13px] font-semibold" : "sr-only"}>
            {toast}
          </div>

          {current ? (
            <NextCard
              key={current.id}
              task={current}
              now={now}
              canSend={canSend}
              inboxHref={`/inbox?uid=${encodeURIComponent(current.item.uid)}&today=${board.id}`}
              onRemind={(at) => finish(current, `المنبّه هيرن ${when(at)}`, at, false, true)}
              onDone={(m, next, missed) => finish(current, m, next, missed)}
              onSent={() => {
                if (!trial) router.refresh();
              }}
            />
          ) : (
            <div className="bg-white rounded-2xl p-8 text-center text-sm font-semibold text-gray-700">خلصت كل شغل النهارده. أي شات جديد هيظهر هنا لوحده.</div>
          )}

          <section className="bg-white rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15px] font-bold">
                خطة اليوم بالساعة{filter && filter !== "late" ? `: ${LABEL[filter]}` : ""} <span className="tabular-nums text-gray-600">(فاضل {open.filter(match).length})</span>
              </h2>
              <div className="flex gap-2">
                {filter && <Chip on={false} onClick={() => setFilter(null)} label="اعرض الكل" n={open.length} />}
                {board.late > 0 && <Chip on={filter === "late"} onClick={() => setFilter("late")} label="متأخر" n={board.late} />}
              </div>
            </div>
            <ol className="flex flex-col gap-1.5">
              {open.filter(match).map((t) => (
                <Row
                  key={t.id}
                  task={t}
                  now={now}
                  active={t === current}
                  onPick={() => {
                    setPicked(t.id);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                />
              ))}
            </ol>
            {moved.length > 0 && !filter && (
              <details>
                <summary className="cursor-pointer text-[13px] font-semibold text-[var(--accent-text)] py-1">اتأجلوا ليوم تاني ({moved.length})</summary>
                <ul className="mt-1.5 divide-y divide-gray-100">
                  {moved.map((t) => (
                    <li key={t.id} className="py-2 text-[13px]">
                      <span className="font-semibold">{t.item.name}</span> <span className="text-gray-600">المنبّه {when(t.at)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {done.some((t) => !filter || t.kind === filter) && (
              <details>
                <summary className="cursor-pointer text-[13px] font-semibold text-emerald-800 py-1">خلصوا ({done.filter((t) => !filter || t.kind === filter).length})</summary>
                <ul className="mt-1.5 divide-y divide-gray-100">
                  {done
                    .filter((t) => !filter || t.kind === filter)
                    .map((t) => (
                      <li key={t.id} className="py-2 flex flex-wrap gap-x-3 text-[13px]">
                        <span className="font-semibold">{t.item.name}</span>
                        <span className="text-gray-600">
                          {t.item.firstTouchToday
                            ? t.id.endsWith(":done")
                              ? `اتكلم ${hour(t.item.firstTouchToday)}`
                              : `اتكلم ${hour(t.item.firstTouchToday)}، وميعاده كان ${hour(t.at)}`
                            : "اتقفل"}
                        </span>
                        {!t.onTime && <span className="font-semibold text-[var(--danger)]">اتأخر</span>}
                      </li>
                    ))}
                </ul>
              </details>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Progress({
  name,
  target,
  day,
  worked,
  total,
  moved,
  late,
  waiting,
}: {
  name: string;
  target: number;
  day: string;
  worked: number;
  total: number;
  moved: number;
  late: number;
  waiting: number;
}) {
  const upcoming = nextTarget(name, day);
  return (
    <div className="bg-white rounded-2xl p-4 flex flex-col gap-2.5">
      <div className="flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm">
        <span className="font-bold tabular-nums">
          {total} تاسك النهارده: خلص {worked}، فاضل {total - worked}
        </span>
        <span className="tabular-nums text-gray-700">
          {late > 0 && <strong className="text-[var(--danger)]">متأخر {late}</strong>}
          {late > 0 && waiting > 0 && " · "}
          {waiting > 0 && `${waiting} للأيام الجاية`}
          {moved > 0 && ` · اتأجل ${moved} ليوم تاني`}
        </span>
      </div>
      <div
        className="h-2.5 rounded-full bg-gray-100 overflow-hidden"
        role="progressbar"
        aria-label="تاسكات النهارده"
        aria-valuenow={worked}
        aria-valuemin={0}
        aria-valuemax={total}
      >
        <div className="h-full rounded-full bg-emerald-600" style={{ width: `${total ? (worked / total) * 100 : 0}%` }} />
      </div>
      {upcoming && (
        <p className="text-[13px] text-gray-700 tabular-nums">
          {isTraining(day) ? `النهارده يوم تدريب، ${target} تاسكات بس` : `الهدف ${target} في اليوم`}، وهيبقى {upcoming.n} من {weekdayOf(upcoming.from)}.
        </p>
      )}
      {total < target && <p className="text-[13px] font-semibold text-[var(--accent-text)]">أقل من {target} تاسك: مفيش عملاء كفاية باسمه يكملوا العدد.</p>}
    </div>
  );
}

// The day's tasks split by kind: how many there are, and how many are done.
function Split({ tasks, filter, onFilter }: { tasks: Task[]; filter: Kind | "late" | null; onFilter: (k: Kind | null) => void }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5" role="group" aria-label="تقسيم التاسكات">
      {KINDS.map((k) => {
        const all = tasks.filter((t) => t.kind === k.key && !t.moved);
        if (!all.length && k.key === "event") return null;
        const done = all.filter((t) => t.done).length;
        return (
          <button
            key={k.key}
            aria-pressed={filter === k.key}
            onClick={() => onFilter(filter === k.key ? null : k.key)}
            className={`rounded-xl px-3.5 py-3 text-right ${TONE[k.key].solid} ${filter === k.key ? "ring-2 ring-offset-2 ring-[var(--navy)]" : ""}`}
          >
            <span className="block text-[13px] font-semibold">{k.label}</span>
            <span className="block text-[24px] leading-tight font-bold tabular-nums">{all.length}</span>
            <span className="block text-[12px] tabular-nums">{all.length ? `خلص ${done}، فاضل ${all.length - done}` : "مفيش النهارده"}</span>
          </button>
        );
      })}
    </div>
  );
}

// Where this customer is in the week of 6 calls (or in the weekly calls after it).
function Tries({ item, now }: { item: WorkItem; now: number }) {
  if (item.revive !== null) {
    return (
      <p className="rounded-lg bg-slate-100 px-3 py-2 text-[13px] font-semibold">
        مردش أسبوع كامل قبل كده. دي المكالمة الأسبوعية {Math.min(item.revive + 1, REVIVE_DAYS.length)} من {REVIVE_DAYS.length}.
      </p>
    );
  }
  const closes = item.streak + 1 >= WEEK_TRIES;
  return (
    <div className="rounded-xl bg-[var(--background)] p-3.5 flex flex-col gap-2.5">
      <div className="flex flex-wrap justify-between gap-2 text-[13px]">
        <span className="font-bold">
          الرنة رقم {Math.min(item.streak + 1, WEEK_TRIES)} من {WEEK_TRIES} لو مردش
        </span>
        <span className={item.weekCalls < MIN_WEEK_CALLS ? "font-semibold text-[var(--accent-text)]" : "text-gray-700"}>
          مكالمات آخر أسبوع: {item.weekCalls} (أقل حاجة {MIN_WEEK_CALLS})
        </span>
      </div>
      <ol className="grid grid-cols-6 gap-1.5">
        {TRY_DAYS.map((d, n) => (
          <li
            key={n}
            className={`rounded-md py-1.5 text-center text-[12px] font-semibold ${n < item.streak ? "bg-slate-600 text-white" : n === item.streak ? "bg-white ring-2 ring-[var(--navy)] text-[var(--navy)]" : "bg-white text-gray-600"}`}
          >
            يوم {d}
          </li>
        ))}
      </ol>
      {closes && (
        <p className="text-[12.5px] text-gray-700">
          لو مردش المرة دي هيتقفل كغير مهتم، ويتجدوله مكالمة أيام{" "}
          {reviveDates(new Date(now))
            .map((d) => shortDay(d))
            .join(" و")}
          .
        </p>
      )}
    </div>
  );
}

function Chip({ on, onClick, label, n, tone }: { on: boolean; onClick: () => void; label: string; n: number; tone?: string }) {
  return (
    <button
      aria-pressed={on}
      onClick={onClick}
      className={`px-3 py-1.5 rounded-full text-[13px] font-semibold ${tone ?? "bg-gray-100 text-gray-800"} ${on ? "ring-2 ring-offset-2 ring-[var(--navy)]" : ""}`}
    >
      {label} <span className="tabular-nums">{n}</span>
    </button>
  );
}

const Tag = ({ kind }: { kind: Kind }) => <span className={`text-[12px] font-semibold rounded-full px-2.5 py-1 ${TONE[kind].solid}`}>{LABEL[kind]}</span>;

function Row({ task, now, active, onPick }: { task: Task; now: number; active: boolean; onPick: () => void }) {
  const i = task.item;
  return (
    <li
      className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border-s-[6px] ps-3 pe-2 py-2 ${TONE[task.kind].border} ${isLate(task, now) ? "bg-red-50" : active ? "bg-gray-100" : TONE[task.kind].soft}`}
    >
      <span className="w-[72px] text-[14px] font-bold tabular-nums">{hour(task.at)}</span>
      <div className="flex-1 min-w-[180px]">
        <div className="text-[13.5px] font-semibold text-[var(--navy)]">{i.name}</div>
        <div className="text-[12px] text-gray-700">{[task.reminder ? "منبّه" : null, task.reason, i.track].filter(Boolean).join(" · ")}</div>
      </div>
      <Tag kind={task.kind} />
      <span className="w-[108px]">
        <Due task={task} now={now} />
      </span>
      <button onClick={onPick} disabled={active} className="text-[12.5px] font-semibold border border-gray-300 bg-white rounded-lg px-3 py-1.5 disabled:opacity-50">
        {active ? "مفتوح" : "افتحه"}
      </button>
    </li>
  );
}

function NextCard({
  task,
  now,
  canSend,
  inboxHref,
  onRemind,
  onDone,
  onSent,
}: {
  task: Task;
  now: number;
  canSend: boolean;
  inboxHref: string;
  onRemind: (at: Date) => void;
  onDone: (m: string, next: Date | null, missed: boolean) => void;
  onSent: () => void;
}) {
  const item = task.item;
  const [choice, setChoice] = useState<Outcome | null>(null);
  const [note, setNote] = useState("");
  const [remind, setRemind] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(outcome: Outcome, at: Date | null, close = false) {
    if (at && isPast(at)) {
      setError("الميعاد ده عدّى. اختار ميعاد جاي.");
      return;
    }
    if (OUTCOMES[outcome].comment && note.trim().length < 3) {
      setError("اكتب كومنت عن المكالمة الأول.");
      return;
    }
    const missed = outcome === "no_answer";
    const weekly = missed && item.revive !== null;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/today/outcome", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uids: [item.uid, ...item.uids.filter((u) => u !== item.uid)],
          outcome,
          at: at?.toISOString() ?? null,
          close,
          weekly,
          calls: item.streak + 1,
          note,
          stage: item.stage,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "ما اتحفظش. جرّب تاني.");
        setBusy(false);
        return;
      }
      onDone(
        at
          ? `${OUTCOMES[outcome].label}، والميعاد الجاي ${when(at)}`
          : missed && close
            ? `اتقفل كغير مهتم بعد ${item.streak + 1} رنات. هيرجع أيام ${reviveDates(new Date()).map(shortDay).join(" و")}`
            : OUTCOMES[outcome].label,
        at,
        missed,
      );
    } catch {
      setError("مفيش اتصال بالإنترنت. النتيجة ما اتحفظتش.");
      setBusy(false);
    }
  }

  async function saveReminder(at: Date) {
    if (isPast(at)) {
      setError("الميعاد ده عدّى. اختار ميعاد جاي.");
      return;
    }
    askToNotify();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/today/reminder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uids: [item.uid, ...item.uids.filter((u) => u !== item.uid)], at: at.toISOString(), note }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        // The same customer can stay on screen (a reminder in a few minutes): close the panel.
        setBusy(false);
        setRemind(false);
        setNote("");
        onRemind(at);
        return;
      }
      setError(data.error || "المنبّه ما اتحفظش. جرّب تاني.");
    } catch {
      setError("مفيش اتصال بالإنترنت. المنبّه ما اتحفظش.");
    }
    setBusy(false);
  }

  function tap(o: Outcome) {
    setRemind(false);
    setError(null);
    if (o === "no_answer") {
      const next = nextTry(item, new Date());
      if (next || item.revive !== null) void save(o, next);
      else setChoice(o);
    } else setChoice(o);
  }

  const presets = timePresets(new Date(now));
  return (
    <section className={`bg-white rounded-2xl border-2 overflow-hidden ${TONE[task.kind].border}`}>
      <div className={`px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[14px] font-bold ${TONE[task.kind].solid}`}>
        <span>
          {LABEL[task.kind]}: {task.reason}
        </span>
        <span className="tabular-nums">
          ميعاده {hour(task.at)}
          {isLate(task, now) && `، متأخر ${span(minutesLate(task, now))}`}
        </span>
      </div>
      <div className="p-5 grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-4 min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[22px] leading-snug font-bold text-[var(--navy)]">{item.name}</h2>
              <p className="text-[13.5px] text-gray-700 mt-1">
                {[item.track, item.job, item.attend === "On-site" ? "حضوري" : item.attend === "Online" ? "أونلاين" : null].filter(Boolean).join(" · ") || "مفيش بيانات من الفورم"}
              </p>
              {!item.agentId && <p className="text-[12.5px] font-semibold text-[var(--accent-text)] mt-0.5">لسه مش مع حد. هيبقى بتاعك أول ما تسجل النتيجة أو ترد.</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {item.phone && (
                <a href={`tel:+${item.phone}`} className="rounded-xl bg-[var(--navy)] text-white px-4 py-2.5 text-[14px] font-semibold">
                  اتصل{" "}
                  <span dir="ltr" className="tabular-nums">
                    {formatPhone(item.phone)}
                  </span>
                </a>
              )}
              <Link href={inboxHref} className="rounded-xl border-2 border-[var(--navy)] text-[var(--navy)] px-4 py-2 text-[14px] font-semibold">
                افتح الشات
              </Link>
              <button
                type="button"
                aria-expanded={remind}
                onClick={() => {
                  setChoice(null);
                  setError(null);
                  setRemind((r) => !r);
                }}
                className="rounded-xl border-2 border-[var(--accent)] text-[var(--accent-text)] px-4 py-2 text-[14px] font-semibold"
              >
                فكّرني بميعاد
              </button>
            </div>
          </div>

          {remind && (
            <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-soft-border)] p-3.5 flex flex-col gap-2.5">
              <span className="text-[13px] font-bold">أفكّرك بيه إمتى بالظبط؟</span>
              <input
                aria-label="ملاحظة المنبّه"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={200}
                placeholder="تفكّر نفسك بإيه؟ (اختياري) مثلاً: يكون خلص شغله"
                className="border border-gray-300 rounded-lg px-3 py-2 text-[13.5px] bg-white"
              />
              <PickTime now={now} busy={busy} presets={soonPresets(new Date(now))} action="شغّل المنبّه" onPick={saveReminder} />
              <span className="text-[12px] text-gray-700">ده مش بيسجل مكالمة. هيرن هنا في الميعاد طول ما الـ CRM مفتوح.</span>
            </div>
          )}

          <dl className="grid gap-y-2 text-[13.5px]">
            <Info label="آخر مكالمة">
              {item.lastCall ? `${item.lastCall.note || "من غير ملاحظة"} (${item.lastCall.by ? `${item.lastCall.by}، ` : ""}${when(item.lastCall.at)})` : "محدش سجّل مكالمة معاه"}
            </Info>
            <Info label="كل المكالمات">{item.attempts}</Info>
            {item.dueAt && <Info label="ميعاد المتابعة">{when(item.dueAt)}</Info>}
            {item.need && <Info label="محتاج الكورس عشان">{item.need}</Info>}
            {item.brief && <Info label="اقتراح">{item.brief}</Info>}
            {item.remindNote && <Info label="ملاحظة المنبّه">{item.remindNote}</Info>}
            <Info label="سجّل يوم">{when(item.createdAt)}</Info>
          </dl>

          <Tries item={item} now={now} />

          {item.otherAgents.length > 0 && (
            <p className="rounded-lg bg-amber-50 text-amber-900 px-3 py-2 text-[13px] font-semibold">
              العميل ده متسجل مرتين، ومع {item.otherAgents.join(" و")} كمان. اتفقوا مين يكلمه.
            </p>
          )}

          <div className="border-t border-gray-100 pt-4 flex flex-col gap-3">
            <h3 className="text-[14px] font-bold">نتيجة المكالمة</h3>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(OUTCOMES) as Outcome[]).map((o) => (
                <button
                  key={o}
                  disabled={busy}
                  aria-pressed={choice === o}
                  onClick={() => tap(o)}
                  className={`rounded-xl border px-4 py-2.5 text-[13.5px] font-semibold disabled:opacity-50 ${
                    choice === o
                      ? "bg-[var(--navy)] text-white border-[var(--navy)]"
                      : o === "subscribed"
                        ? "border-emerald-600 text-emerald-800"
                        : "border-gray-300 hover:border-[var(--navy)]"
                  }`}
                >
                  {OUTCOMES[o].label}
                </button>
              ))}
            </div>

            <label className="text-[13px] font-semibold flex flex-col gap-1">
              الكومنت{choice && !OUTCOMES[choice].comment ? " (اختياري)" : " (مطلوب لو رد عليك)"}
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                placeholder="قال إيه؟ مثلاً: عايز راوند السبت وهيرد بكرة"
                className="border border-gray-300 rounded-lg px-3 py-2.5 text-[14px] font-normal"
              />
            </label>

            {choice && OUTCOMES[choice].needsTime && (
              <div className="flex flex-col gap-2 rounded-xl bg-[var(--background)] p-3.5">
                <span className="text-[13px] font-bold">هتكلمه تاني إمتى؟</span>
                <PickTime now={now} busy={busy} presets={presets} action="احفظ الميعاد" onPick={(at) => save(choice, at)} />
                <div className="flex flex-wrap gap-2 items-center">
                  {OUTCOMES[choice].canClose && (
                    <button disabled={busy} onClick={() => save(choice, null, true)} className="text-[13px] font-semibold text-[var(--danger)] px-2 py-2">
                      اقفله بسبب السعر
                    </button>
                  )}
                </div>
              </div>
            )}

            {choice && !OUTCOMES[choice].needsTime && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--background)] p-3.5 text-[13px]">
                {choice === "no_answer" ? (
                  <>
                    <span className="font-semibold">رنيت عليه {item.streak + 1} مرات ومردش. هيتكتب عليه «غير مهتم» وعدد الرنات.</span>
                    <button
                      disabled={busy}
                      onClick={() => save("no_answer", null, true)}
                      className="bg-[var(--navy)] text-white rounded-lg px-3.5 py-2 font-semibold disabled:opacity-40"
                    >
                      اقفل أسبوعه
                    </button>
                  </>
                ) : (
                  <>
                    <span className="font-semibold">{choice === "subscribed" ? "هيتسجل كمشترك ويخرج من القايمة. الفلوس وصلت؟" : "هيتقفل ويخرج من القايمة."}</span>
                    <button disabled={busy} onClick={() => save(choice, null)} className="bg-[var(--navy)] text-white rounded-lg px-3.5 py-2 font-semibold disabled:opacity-40">
                      {choice === "subscribed" ? "أيوه، سجّل الاشتراك" : "اقفل العميل"}
                    </button>
                  </>
                )}
              </div>
            )}

            {error && (
              <p role="alert" className="text-[13px] font-semibold text-[var(--danger)]">
                {error}
              </p>
            )}
          </div>
        </div>
        <TodayChat inboxHref={inboxHref} uid={item.uid} name={item.name} canSend={canSend} onSent={onSent} />
      </div>
    </section>
  );
}

// Ready times, or an exact day and hour (Cairo time).
function PickTime({ now, busy, presets, action, onPick }: { now: number; busy: boolean; presets: { label: string; at: Date }[]; action: string; onPick: (at: Date) => void }) {
  const [day, setDay] = useState(() => dayKey(new Date(now)));
  const [time, setTime] = useState("");
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            disabled={busy}
            onClick={() => onPick(p.at)}
            className="bg-white border border-gray-300 rounded-lg px-3 py-2 text-[13px] font-semibold hover:border-[var(--navy)] disabled:opacity-50"
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 items-end text-[12.5px] font-semibold">
        <label className="flex flex-col gap-1">
          اليوم
          <input
            type="date"
            value={day}
            min={dayKey(new Date(now))}
            onChange={(e) => setDay(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-[13px] bg-white font-normal"
          />
        </label>
        <label className="flex flex-col gap-1">
          الساعة بالظبط
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-[13px] bg-white font-normal" />
        </label>
        <button
          type="button"
          disabled={busy || !time || !day}
          onClick={() => {
            const [h, m] = time.split(":").map(Number);
            onPick(cairoAt(day, h * 60 + m));
          }}
          className="bg-[var(--navy)] text-white rounded-lg px-3.5 py-2.5 text-[13px] font-semibold disabled:opacity-40"
        >
          {action}
        </button>
      </div>
    </>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="text-gray-600 shrink-0">{label}:</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

type Board = Group & { tasks: Task[]; worked: number; late: number; waiting: number };

function TeamBoard({ day, boards, now, orphans }: { day: string; boards: Board[]; now: number; orphans: number }) {
  const urgent = boards.flatMap((b) => b.tasks.filter((t) => !t.done && !t.moved && t.item.urgent).map((t) => ({ t, rep: b })));
  urgent.sort((a, b) => Date.parse(a.t.at) - Date.parse(b.t.at));
  return (
    <>
      <section className="bg-white rounded-2xl p-4 overflow-x-auto">
        <table className="w-full text-[13px] min-w-[720px]">
          <thead>
            <tr className="text-gray-600 text-right">
              {["السيلز", "التاسكات", "خلص", "متأخر", "اتأجل", ...KINDS.filter((k) => k.key !== "event").map((k) => k.label), "للأيام الجاية"].map((h) => (
                <th key={h} className="py-2 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {boards.map((b) => {
              return (
                <tr key={b.id} className="border-t border-gray-100">
                  <td className="py-2.5 font-semibold text-[var(--navy)]">
                    <Link href={`/today?agent=${b.id}`} className="underline underline-offset-2">
                      {b.name}
                    </Link>
                  </td>
                  <td className="font-bold">{b.tasks.filter((t) => !t.moved).length}</td>
                  <td>{b.worked}</td>
                  <td className={b.late ? "font-bold text-[var(--danger)]" : ""}>{b.late}</td>
                  <td>{b.tasks.filter((t) => t.moved).length}</td>
                  {KINDS.filter((k) => k.key !== "event").map((k) => (
                    <td key={k.key}>{b.tasks.filter((t) => t.kind === k.key).length}</td>
                  ))}
                  <td>{b.waiting}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {orphans > 0 && (
          <p className="mt-3 text-[13px] font-semibold text-[var(--accent-text)]">{orphans} عميل محتاجين شغل ومتسجلين باسم حد برّه الخطة، فمحدش هيكلمهم. وزعهم من صفحة Leads.</p>
        )}
      </section>
      <section className="bg-white rounded-2xl p-4 overflow-x-auto">
        <h2 className="text-[15px] font-bold">زيادة التاسكات</h2>
        <p className="text-[13px] text-gray-700 mt-0.5 mb-2">{isTraining(day) && "النهارده يوم تدريب بعدد قليل. "}الأرقام بتتغير لوحدها في التاريخ المكتوب.</p>
        <table className="w-full text-[13px] min-w-[520px]">
          <thead>
            <tr className="text-gray-600 text-right">
              <th className="py-2 font-semibold">السيلز</th>
              {isTraining(day) && <th className="py-2 px-2 font-semibold text-[var(--accent-text)]">النهارده (تدريب)</th>}
              {STEP_STARTS.map((s, n) => (
                <th key={s} className={`py-2 px-2 font-semibold ${!isTraining(day) && n === stepOn(day) ? "text-[var(--accent-text)]" : ""}`}>
                  من {weekdayOf(s)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {boards.map((b) => (
              <tr key={b.id} className="border-t border-gray-100">
                <td className="py-2.5 font-semibold text-[var(--navy)]">{b.name}</td>
                {isTraining(day) && <td className="px-2 font-bold text-[var(--accent-text)]">{trainingOf(b.name)}</td>}
                {rampOf(b.name).map((n, s) => (
                  <td key={s} className={`px-2 ${!isTraining(day) && s === stepOn(day) ? "font-bold text-[var(--accent-text)]" : ""}`}>
                    {n}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {urgent.length > 0 && (
        <section className="bg-white rounded-2xl p-4">
          <h2 className="text-[15px] font-bold text-red-700 mb-2">مستنيين رد دلوقتي ({urgent.length})</h2>
          <ul className="divide-y divide-gray-100">
            {urgent.map(({ t, rep }) => (
              <li key={rep.id + t.id} className="py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
                <span className="font-semibold flex-1 min-w-[160px]">{t.item.name}</span>
                <span className="text-gray-700">{t.reason}</span>
                <span className="font-semibold">{rep.name}</span>
                <span className="w-[72px] tabular-nums">{hour(t.at)}</span>
                <Due task={t} now={now} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
