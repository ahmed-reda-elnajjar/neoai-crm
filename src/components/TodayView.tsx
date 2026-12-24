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
  const [chatOpen, setChatOpen] = useState(!!openUid); // phones show the list or the chat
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

  function openTask(t: Task) {
    setPicked(t.id);
    setChatOpen(true);
  }

  function finish(task: Task, message: string, next: Date | null, missed: boolean, reminder = false) {
    setLocal((l) => ({ ...l, [task.item.key]: { at: new Date().toISOString(), next: next?.toISOString() ?? null, missed, reminder } }));
    setPicked(null);
    setBackTo(undefined);
    setToast(`${task.item.name}: ${message}`);
    if (!trial) router.refresh();
  }

  return (
    <div dir="rtl" className={`p-4 ${board ? "" : "md:p-8"} flex items-start gap-4 max-w-[1600px]`}>
      {board && (
        <>
          <ReminderBell tasks={tasks} now={now} onOpen={openTask} />
          {/* The open chat: fixed on the right on a computer, full screen on a phone. */}
          <section
            aria-label={current ? `شات ${current.item.name}` : "الشات"}
            className={`${chatOpen ? "flex" : "hidden"} md:flex flex-col bg-white overflow-hidden max-md:fixed max-md:inset-x-0 max-md:top-14 max-md:bottom-16 max-md:z-10 md:sticky md:top-4 md:h-[calc(100vh-2rem)] md:w-[380px] xl:w-[440px] md:shrink-0 md:rounded-2xl md:shadow-sm`}
          >
            {current ? (
              <CustomerPanel
                key={current.id}
                task={current}
                now={now}
                canSend={canSend}
                focus={picked === current.id}
                inboxHref={`/inbox?uid=${encodeURIComponent(current.item.uid)}&today=${board.id}`}
                onBack={() => setChatOpen(false)}
                onRemind={(at) => finish(current, `المنبّه هيرن ${when(at)}`, at, false, true)}
                onDone={(m, next, missed) => finish(current, m, next, missed)}
                onSent={() => {
                  if (!trial) router.refresh();
                }}
              />
            ) : (
              <p className="m-auto p-8 text-center text-sm font-semibold text-gray-700">خلصت كل شغل النهارده. أي شات جديد هيظهر هنا لوحده.</p>
            )}
          </section>
        </>
      )}
      <div className="flex-1 min-w-0 flex flex-col gap-4">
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
                  <Row key={t.id} task={t} now={now} active={t === current} onPick={() => openTask(t)} />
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
    <div className="grid grid-cols-3 xl:grid-cols-6 gap-2" role="group" aria-label="تقسيم التاسكات">
      {KINDS.map((k) => {
        const all = tasks.filter((t) => t.kind === k.key && !t.moved);
        if (!all.length && k.key === "event") return null;
        const done = all.filter((t) => t.done).length;
        return (
          <button
            key={k.key}
            aria-pressed={filter === k.key}
            onClick={() => onFilter(filter === k.key ? null : k.key)}
            className={`rounded-xl px-3 py-2 text-right ${TONE[k.key].solid} ${filter === k.key ? "ring-2 ring-offset-2 ring-[var(--navy)]" : ""}`}
          >
            <span className="block text-[13px] font-semibold">{k.label}</span>
            <span className="block text-[20px] leading-tight font-bold tabular-nums">{all.length}</span>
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
    <li>
      <button
        type="button"
        onClick={onPick}
        aria-current={active ? "true" : undefined}
        className={`w-full text-right flex items-center gap-3 rounded-lg border-s-[6px] ps-3 pe-2.5 py-2 ${TONE[task.kind].border} ${active ? "bg-[var(--accent-soft)]" : isLate(task, now) ? "bg-red-50" : "bg-white hover:bg-gray-50"}`}
      >
        <span className="w-[66px] shrink-0 text-[14px] font-bold tabular-nums">{hour(task.at)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold text-[var(--navy)]">{i.name}</span>
          <span className="block truncate text-[12px] text-gray-700">{[task.reminder ? "منبّه" : null, task.reason].filter(Boolean).join(" · ")}</span>
        </span>
        <span className="shrink-0 flex flex-col items-end gap-1">
          <Tag kind={task.kind} />
          <Due task={task} now={now} />
        </span>
      </button>
    </li>
  );
}

function CustomerPanel({
  task,
  now,
  canSend,
  focus,
  inboxHref,
  onBack,
  onRemind,
  onDone,
  onSent,
}: {
  task: Task;
  now: number;
  canSend: boolean;
  focus: boolean; // opened by a tap: start typing right away
  inboxHref: string;
  onBack: () => void;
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

  const panel = "rounded-xl bg-[var(--background)] p-3 flex flex-col gap-2 text-[13px]";
  const about = [item.track, item.job, item.attend === "On-site" ? "حضوري" : item.attend === "Online" ? "أونلاين" : null].filter(Boolean).join(" · ");
  return (
    <>
      <header className="shrink-0 bg-[var(--navy)] text-white px-3.5 py-2.5 flex items-center gap-2.5">
        <button type="button" onClick={onBack} aria-label="ارجع للتاسكات" className="md:hidden w-9 h-9 -ms-1.5 shrink-0 rounded-full text-[20px]">
          →
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[16px] leading-snug font-bold">{item.name}</h2>
          <p className="truncate text-[12px] text-white/80">
            {LABEL[task.kind]} · {hour(task.at)}
            {isLate(task, now) && ` · متأخر ${span(minutesLate(task, now))}`}
          </p>
        </div>
        <button
          type="button"
          aria-expanded={remind}
          onClick={() => {
            setChoice(null);
            setError(null);
            setRemind((r) => !r);
          }}
          className={`shrink-0 rounded-lg px-2.5 py-2 text-[12.5px] font-semibold ${remind ? "bg-white text-[var(--navy)]" : "bg-white/15"}`}
        >
          فكّرني
        </button>
        {item.phone && (
          <a
            href={`tel:+${item.phone}`}
            aria-label={`اتصل ${formatPhone(item.phone)}`}
            title={formatPhone(item.phone)}
            className="shrink-0 rounded-lg bg-[var(--accent)] text-[var(--navy)] px-3.5 py-2 text-[13px] font-bold"
          >
            اتصل
          </a>
        )}
      </header>

      <details className="shrink-0 border-b border-gray-200 bg-white px-3.5 text-[12.5px]">
        <summary className="cursor-pointer py-2 truncate text-gray-700">
          <span className="font-semibold text-[var(--navy)]">{item.revive !== null ? "مكالمة أسبوعية" : `الرنة ${Math.min(item.streak + 1, WEEK_TRIES)} من ${WEEK_TRIES}`}</span>
          {" · "}
          {item.lastCall ? `آخر مكالمة: ${item.lastCall.note || "من غير كومنت"}` : "محدش كلمه قبل كده"}
        </summary>
        <div className="pb-3 flex flex-col gap-2.5 max-h-[38vh] overflow-y-auto">
          <dl className="grid gap-y-1.5">
            {about && <Info label="البيانات">{about}</Info>}
            {item.phone && (
              <Info label="الرقم">
                <span dir="ltr">{formatPhone(item.phone)}</span>
              </Info>
            )}
            {item.lastCall && (
              <Info label="آخر مكالمة">{`${item.lastCall.note || "من غير كومنت"} (${item.lastCall.by ? `${item.lastCall.by}، ` : ""}${when(item.lastCall.at)})`}</Info>
            )}
            {item.dueAt && <Info label="ميعاد المتابعة">{when(item.dueAt)}</Info>}
            {item.remindNote && <Info label="ملاحظة المنبّه">{item.remindNote}</Info>}
            {item.need && <Info label="محتاج الكورس عشان">{item.need}</Info>}
            {item.brief && <Info label="اقتراح">{item.brief}</Info>}
            <Info label="سجّل يوم">{when(item.createdAt)}</Info>
          </dl>
          <Tries item={item} now={now} />
          <Link href={inboxHref} className="self-start font-semibold text-[var(--accent-text)] underline underline-offset-2">
            ملفات وفويس من الـ Inbox
          </Link>
        </div>
      </details>

      {(item.otherAgents.length > 0 || !item.agentId) && (
        <p className="shrink-0 bg-amber-50 text-amber-900 px-3.5 py-1.5 text-[12px] font-semibold">
          {item.otherAgents.length > 0 ? `متسجل مرتين، ومع ${item.otherAgents.join(" و")} كمان. اتفقوا مين يكلمه.` : "لسه مش مع حد. هيبقى بتاعك أول ما ترد أو تسجل نتيجة."}
        </p>
      )}

      <TodayChat uid={item.uid} name={item.name} canSend={canSend} focus={focus} onSent={onSent} />

      <div className="shrink-0 border-t border-gray-200 bg-white px-3 pt-2 pb-2.5 flex flex-col gap-2">
        {remind && (
          <div className={panel}>
            <span className="font-bold">أفكّرك بيه إمتى بالظبط؟</span>
            <PickTime now={now} busy={busy} presets={soonPresets(new Date(now))} action="شغّل المنبّه" onPick={saveReminder} />
            <span className="text-[12px] text-gray-700">بيرن طول ما الصفحة مفتوحة، ومش بيتحسب مكالمة.</span>
          </div>
        )}
        {choice && OUTCOMES[choice].needsTime && (
          <div className={panel}>
            <span className="font-bold">هتكلمه تاني إمتى؟</span>
            <PickTime now={now} busy={busy} presets={timePresets(new Date(now))} action="احفظ الميعاد" onPick={(at) => save(choice, at)} />
            {OUTCOMES[choice].canClose && (
              <button disabled={busy} onClick={() => save(choice, null, true)} className="self-start font-semibold text-[var(--danger)]">
                اقفله بسبب السعر
              </button>
            )}
          </div>
        )}
        {choice && !OUTCOMES[choice].needsTime && (
          <div className={panel}>
            <span className="font-semibold">
              {choice === "no_answer"
                ? `رنيت عليه ${item.streak + 1} مرات ومردش. هيتكتب عليه «غير مهتم» وعدد الرنات.`
                : choice === "subscribed"
                  ? "هيتسجل كمشترك. الفلوس وصلت؟"
                  : "هيتقفل ويخرج من التاسكات."}
            </span>
            <button
              disabled={busy}
              onClick={() => (choice === "no_answer" ? save("no_answer", null, true) : save(choice, null))}
              className="self-start bg-[var(--navy)] text-white rounded-lg px-3.5 py-2 font-semibold disabled:opacity-40"
            >
              {choice === "no_answer" ? "اقفل أسبوعه" : choice === "subscribed" ? "أيوه، سجّل الاشتراك" : "اقفل العميل"}
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="text-[12.5px] font-semibold text-[var(--danger)]">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="نتيجة المكالمة">
          {(Object.keys(OUTCOMES) as Outcome[]).map((o) => (
            <button
              key={o}
              disabled={busy}
              aria-pressed={choice === o}
              onClick={() => tap(o)}
              className={`rounded-full border px-2.5 py-1 text-[12px] font-semibold disabled:opacity-50 ${
                choice === o
                  ? "bg-[var(--navy)] text-white border-[var(--navy)]"
                  : o === "subscribed"
                    ? "border-emerald-600 text-emerald-800"
                    : "border-gray-300 text-gray-800 hover:border-[var(--navy)]"
              }`}
            >
              {OUTCOMES[o].label}
            </button>
          ))}
        </div>
        <input
          aria-label="كومنت المكالمة"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          placeholder={remind ? "تفكّر نفسك بإيه؟ (اختياري)" : "كومنت المكالمة (مطلوب لو رد)"}
          className="w-full border-b border-gray-300 focus:border-[var(--navy)] outline-none px-1 py-1 text-[12.5px]"
        />
      </div>
    </>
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
