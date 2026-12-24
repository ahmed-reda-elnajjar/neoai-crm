import type { LeadOverview } from "@/lib/types";
import { leadPhone } from "@/lib/phone";
import { dayKey } from "@/lib/activity";

// "شغلي النهارده": turns the customer list into one timed plan per salesperson, so nobody
// has to choose who to call next. Pure functions only (no database access).

export const DAILY_TARGET = 30; // customers planned per salesperson per day; urgent chats come on top
const START = 10 * 60; // working day, minutes after midnight, Cairo
const END = 18 * 60;
const BREAK = [13 * 60 + 30, 14 * 60] as const;
export const REPLY_MINUTES = 15; // a new chat or a waiting customer
const GRACE_MINUTES = 5; // after the slot, before a task counts as late
const MAX_TOTAL_TRIES = 6;
const DAY = 864e5;
const MIN = 6e4;
const EVENT = /free event/i;

export type CallEntry = { at: string; by: string | null; note: string | null };
export type ActivityRow = { uid: string; created_at: string; sales_msgs: number; customer_msgs: number; first_contact_at?: string | null; call_log: CallEntry[] };
export type Signal = {
  uid: string;
  last_customer_at: string | null;
  last_customer_text: string | null;
  last_touch_at: string | null;
  first_touch_today: string | null;
  asks_price: boolean;
};

export type Kind = "now" | "hot" | "due" | "fresh" | "retry" | "event";
export const KINDS: { key: Kind; label: string; hint: string }[] = [
  { key: "now", label: "رد فورًا", hint: "كلمنا جديد أو مستني رد" },
  { key: "hot", label: "قريب من الدفع", hint: "سأل عن السعر أو قال هيدفع" },
  { key: "due", label: "ميعاد متابعة", hint: "اتفقنا نكلمه" },
  { key: "fresh", label: "محدش كلمه", hint: "أول مكالمة" },
  { key: "retry", label: "محاولة تانية", hint: "اتكلم قبل كده" },
  { key: "event", label: "إيفنت مجاني", hint: "آخر الأولوية" },
];
const RANK = Object.fromEntries(KINDS.map((k, i) => [k.key, i])) as Record<Kind, number>;

export type WorkItem = {
  key: string;
  uid: string; // the record we open and log on
  uids: string[]; // every record of this person that this user can see
  name: string;
  phone: string | null;
  track: string | null;
  stage: LeadOverview["stage"];
  job: string | null;
  attend: string | null;
  need: string | null;
  kind: Kind | null; // null = nothing to do now
  reason: string;
  waitingSince: string | null; // when the customer started waiting for us
  dueAt: string | null;
  createdAt: string;
  attempts: number;
  triesToday: number;
  recentDays: number; // earlier days with a call, last 10 days
  lastCall: CallEntry | null;
  lastTouch: string | null;
  firstTouchToday: string | null;
  lastText: string | null; // the customer's last message
  agentId: string | null;
  agentName: string | null;
  otherAgents: string[]; // same phone, handled by someone else too
  brief: string | null;
};
export type PlanRow = { key: string; kind: Kind; at: string };
export type Rep = { id: string; name: string; active: boolean };

// ---- Cairo time ----

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const cairoMinutes = (d: Date) => {
  const [h, m] = clock.format(d).split(":").map(Number);
  return h * 60 + m;
};
// The instant of "minutes after midnight" on a Cairo calendar day.
export function cairoAt(day: string, minutes: number): Date {
  const guess = new Date(Date.parse(`${day}T00:00:00Z`) + minutes * MIN - 2 * 60 * MIN);
  const diff = (Date.parse(`${dayKey(guess)}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / MIN + cairoMinutes(guess) - minutes;
  return new Date(guess.getTime() - diff * MIN); // summer time
}
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
export const isDayOff = (day: string) => weekday(day) === 5;
function addDays(day: string, n: number) {
  const next = (d: string, k: number) => new Date(Date.parse(`${d}T12:00:00Z`) + k * DAY).toISOString().slice(0, 10);
  const d = next(day, n);
  return isDayOff(d) ? next(d, 1) : d;
}

// ---- Who needs what ----

// What the customer promised, read from the salesperson's own call note.
const PAY = /(هتدفع|هيدفع|ادفع|أدفع|ديبوز|هيحجز|هتحجز|يحجز|هتحول|هيحول|هيشترك|هتشترك)/;
const NOT_PAY = /(لو اشت|غالي|مش هي|مش هت|بعد رمضان|العمليات)/;
const promisedToPay = (note: string | null | undefined) => !!note && PAY.test(note) && !NOT_PAY.test(note);
export const PRICE = /(سعر|بكام|بكم|تكلف|الدفع|ادفع|أدفع|تقسيط|قسط|احجز|أحجز|خصم|price|cost)/i;

const field = (notes: string, label: string) => {
  const hit = [...notes.matchAll(new RegExp(`${label}: ([^\\n]+)`, "g"))].pop();
  return hit ? hit[1].trim() : null;
};
const max = (v: (string | null | undefined)[]) =>
  v.filter((x): x is string => !!x).sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1) ?? null;
const ms = (v: string | null) => (v ? Date.parse(v) : 0);

export function buildPeople(leads: LeadOverview[], activity: ActivityRow[], signals: Signal[], now: Date): WorkItem[] {
  const act = new Map(activity.map((a) => [a.uid, a]));
  const sig = new Map(signals.map((s) => [s.uid, s]));
  const today = dayKey(now);
  const t = now.getTime();

  // One person = one task, even when the form and WhatsApp created two records.
  const people = new Map<string, LeadOverview[]>();
  for (const l of leads) {
    const k = leadPhone(l).phone ?? l.uid;
    const list = people.get(k);
    if (list) list.push(l);
    else people.set(k, [l]);
  }

  const items: WorkItem[] = [];
  for (const [key, recs] of people) {
    const main = [...recs].sort((a, b) => b.message_count - a.message_count || ms(b.last_message_at) - ms(a.last_message_at))[0];
    const calls = recs.flatMap((r) => act.get(r.uid)?.call_log ?? []).sort((a, b) => ms(a.at) - ms(b.at));
    const signs = recs.map((r) => sig.get(r.uid)).filter((s): s is Signal => !!s);
    const lastCall = calls.at(-1) ?? null;
    const lastTouch = max([...signs.map((s) => s.last_touch_at), lastCall?.at]);
    const lastCustomer = max(signs.map((s) => s.last_customer_at));
    const createdAt = [...recs].sort((a, b) => ms(a.created_at) - ms(b.created_at))[0].created_at;
    const flagged = recs.filter((r) => r.needs_followup);
    const dueAt = max(flagged.map((r) => r.followup_at));
    const closed = recs.some((r) => r.stage === "confirmed" || r.stage === "lost");
    const eventOnly = recs.every((r) => EVENT.test(r.track ?? ""));
    const waiting = ms(lastCustomer) > ms(lastTouch);
    const price = signs.some((s) => s.asks_price) && waiting;
    const touchedToday = !!lastTouch && dayKey(lastTouch) === today;
    const later = !!dueAt && dayKey(dueAt) > today;

    let kind: Kind | null = null;
    let reason = "";
    let waitingSince: string | null = null;
    if (closed) kind = null;
    else if (waiting && t - ms(lastCustomer) < 3 * DAY && (!eventOnly || price)) {
      [kind, reason, waitingSince] = ["now", price ? "سأل عن السعر ومحدش من السيلز رد" : "بعت رسالة ومحدش من السيلز رد", lastCustomer];
    } else if (!lastTouch && !eventOnly && t - ms(createdAt) < 2 * DAY) {
      [kind, reason, waitingSince] = ["now", "عميل جديد، محدش رد عليه", createdAt];
    } else if (later) kind = null; // agreed on another day
    else if (price && t - ms(lastCustomer) < 30 * DAY) [kind, reason] = ["hot", "سأل عن السعر أو الدفع ومحدش رجعله"];
    else if (promisedToPay(lastCall?.note) && !touchedToday && t - ms(lastCall!.at) < 21 * DAY) [kind, reason] = ["hot", "قال هيدفع أو يحجز"];
    else if (dueAt) [kind, reason] = ["due", dayKey(dueAt) < today ? "ميعاد متابعته فات" : "ميعاد متابعته النهارده"];
    else if (touchedToday) kind = null;
    else if (eventOnly && !calls.length) [kind, reason] = ["event", "سجل في الإيفنت المجاني بس"];
    else if (!lastTouch) [kind, reason] = ["fresh", "محدش كلمه خالص"];
    else {
      const gap = [1, 1, 2, 3][Math.min(calls.length, 3)];
      if (dayKey(new Date(ms(lastTouch) + gap * DAY)) <= today) [kind, reason] = ["retry", calls.length ? "اتكلم قبل كده ومفيش ميعاد" : "اتبعتله رسالة بس، محتاج مكالمة"];
    }

    const notes = recs.map((r) => r.notes).filter(Boolean).join("\n");
    const callDays = new Set(calls.filter((c) => t - ms(c.at) < 10 * DAY).map((c) => dayKey(c.at)));
    callDays.delete(today);
    const agents = [...new Set(recs.map((r) => r.assigned_agent_name).filter(Boolean) as string[])];
    items.push({
      key,
      uid: main.uid,
      uids: recs.map((r) => r.uid),
      name: main.name || recs.find((r) => r.name)?.name || "عميل بدون اسم",
      phone: leadPhone(main).phone,
      track: main.track ?? recs.find((r) => r.track)?.track ?? null,
      stage: main.stage,
      job: field(notes, "الوظيفة"),
      attend: field(notes, "الحضور"),
      need: field(notes, "محتاج الكورس عشان"),
      kind,
      reason,
      waitingSince,
      dueAt,
      createdAt,
      attempts: calls.length,
      triesToday: calls.filter((c) => dayKey(c.at) === today).length,
      recentDays: callDays.size,
      lastCall,
      lastTouch,
      firstTouchToday: signs.map((s) => s.first_touch_today).filter((x): x is string => !!x).sort((a, b) => ms(a) - ms(b))[0] ?? null,
      lastText: signs.find((s) => s.last_customer_at === lastCustomer)?.last_customer_text ?? null,
      agentId: main.assigned_agent,
      agentName: main.assigned_agent_name,
      otherAgents: agents.filter((a) => a !== main.assigned_agent_name),
      brief: main.next_action || main.sales_brief || null,
    });
  }
  return items;
}

// A chat nobody owns yet gets one salesperson, always the same one, without anyone
// having to coordinate (highest hash wins).
export function repFor(key: string, reps: Rep[]): string | null {
  const pool = reps.some((r) => r.active) ? reps.filter((r) => r.active) : reps;
  let best: string | null = null;
  let top = -1;
  for (const r of pool) {
    let h = 2166136261;
    for (const ch of key + r.id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
    if (h > top) [best, top] = [r.id, h];
  }
  return best;
}

// ---- The plan: 30 customers, each with a fixed time ----

export function buildPlan(items: WorkItem[], now: Date): PlanRow[] {
  const day = dayKey(now);
  // Opened in the middle of the day: customers already handled today count towards the 30.
  const room = DAILY_TARGET - items.filter((i) => i.firstTouchToday).length;
  const urgent = items.filter((i) => i.kind === "now").length;
  const todo = items
    .filter((i) => i.kind)
    .sort((a, b) => {
      const r = RANK[a.kind!] - RANK[b.kind!];
      if (r) return r;
      if (a.kind === "now") return ms(a.waitingSince) - ms(b.waitingSince); // waiting longest first
      if (a.kind === "due") return ms(b.dueAt) - ms(a.dueAt); // recent promises are warmer
      if (a.kind === "retry") return a.attempts - b.attempts || ms(b.createdAt) - ms(a.createdAt);
      return ms(b.createdAt) - ms(a.createdAt);
    })
    .slice(0, Math.min(DAILY_TARGET, Math.max(room, urgent, 0)));

  const startAt = Math.max(START, Math.ceil(cairoMinutes(now) / 5) * 5);
  if (startAt >= END) return [];
  const rest = startAt < BREAK[1] ? BREAK[1] - Math.max(BREAK[0], startAt) : 0;
  const gap = Math.min(15, Math.max(8, Math.floor((END - startAt - rest) / Math.max(todo.length, 1))));

  // Customers who agreed on an hour today keep that hour; the rest fill the slots in order.
  const rows: PlanRow[] = [];
  const agreed = (i: WorkItem) => i.kind === "due" && !!i.dueAt && dayKey(i.dueAt) === day && ms(i.dueAt) > now.getTime();
  for (const i of todo.filter(agreed)) rows.push({ key: i.key, kind: "due", at: new Date(i.dueAt!).toISOString() });
  const taken = rows.map((r) => cairoMinutes(new Date(r.at)));
  const queue = todo.filter((i) => !agreed(i));
  for (let m = startAt; m < END && queue.length; m += gap) {
    if (m >= BREAK[0] && m < BREAK[1]) m = BREAK[1];
    if (taken.some((x) => Math.abs(x - m) < gap / 2)) continue;
    // Didn't answer in the morning -> try the afternoon, and the other way round.
    const morning = m < 14 * 60;
    let pick = 0;
    if (RANK[queue[0].kind!] >= RANK.due) {
      const p = queue.findIndex((i) => i.kind === queue[0].kind && (!i.lastCall || cairoMinutes(new Date(i.lastCall.at)) < 14 * 60 !== morning));
      if (p > 0) pick = p;
    }
    const [i] = queue.splice(pick, 1);
    rows.push({ key: i.key, kind: i.kind!, at: cairoAt(day, m).toISOString() });
  }
  return rows.sort((a, b) => ms(a.at) - ms(b.at));
}

export type Task = {
  id: string;
  item: WorkItem;
  kind: Kind;
  reason: string;
  at: string; // the time it must be done by
  extra: boolean; // came in after the plan was made
  done: boolean;
  onTime: boolean;
};

// Plan + what happened since: new chats and second tries join the list with their own time.
export function buildTasks(plan: PlanRow[], items: WorkItem[], now: Date): Task[] {
  const today = dayKey(now);
  const byKey = new Map(items.map((i) => [i.key, i]));
  const tasks: Task[] = [];
  const covered = new Set<string>();
  const replyBy = (i: WorkItem) => new Date(Math.max(ms(i.waitingSince), cairoAt(today, START).getTime()) + REPLY_MINUTES * MIN).toISOString();

  for (const p of plan) {
    const item = byKey.get(p.key);
    if (!item) continue; // moved to someone else
    const closed = item.stage === "confirmed" || item.stage === "lost";
    const done = !!item.firstTouchToday || closed;
    const wrote = !done && item.kind === "now" && p.kind !== "now";
    const at = wrote && ms(replyBy(item)) < ms(p.at) ? replyBy(item) : p.at;
    if (!done) covered.add(p.key);
    tasks.push({
      id: p.key,
      item,
      kind: wrote ? "now" : p.kind,
      reason: item.reason,
      at,
      extra: false,
      done,
      onTime: done && (!item.firstTouchToday || ms(item.firstTouchToday) <= ms(at) + GRACE_MINUTES * MIN),
    });
  }
  const planned = new Set(plan.map((p) => p.key));
  for (const i of items) {
    if (covered.has(i.key) || i.stage === "confirmed" || i.stage === "lost") continue;
    if (i.kind === "now") {
      tasks.push({ id: `${i.key}:now`, item: i, kind: "now", reason: i.reason, at: replyBy(i), extra: true, done: false, onTime: false });
    } else if (i.dueAt && dayKey(i.dueAt) === today && ms(i.dueAt) > ms(i.lastTouch) && (planned.has(i.key) || i.firstTouchToday)) {
      const second = i.triesToday > 0;
      tasks.push({ id: `${i.key}:again`, item: i, kind: "due", reason: second ? "المحاولة التانية النهارده" : "اتفقنا نكلمه النهارده", at: new Date(i.dueAt).toISOString(), extra: true, done: false, onTime: false });
    }
  }
  return tasks.sort((a, b) => ms(a.at) - ms(b.at));
}

export const minutesLate = (task: Task, now: number) => (task.done ? 0 : Math.floor((now - ms(task.at)) / MIN));
export const isLate = (task: Task, now: number) => minutesLate(task, now) > GRACE_MINUTES;

// What to do next: someone waiting for a reply right now, otherwise the earliest time.
export function nextTask(tasks: Task[], now: number): Task | undefined {
  const open = tasks.filter((x) => !x.done);
  return open.find((x) => x.kind === "now" && x.extra) ?? open.find((x) => x.kind === "now" && ms(x.at) <= now) ?? open[0];
}

// ---- Outcomes (what the salesperson taps after a call) ----

export type Outcome = "no_answer" | "interested" | "will_pay" | "price" | "not_interested" | "wrong_number" | "subscribed";
export const OUTCOMES: Record<Outcome, { label: string; note: string; needsTime: boolean; canClose?: boolean }> = {
  no_answer: { label: "مردش", note: "لم يتم الرد", needsTime: false },
  interested: { label: "مهتم، متابعة", note: "مهتم، محتاج متابعة", needsTime: true },
  will_pay: { label: "هيدفع أو يحجز", note: "قال هيدفع أو يحجز", needsTime: true },
  price: { label: "السعر غالي", note: "السعر غالي عليه", needsTime: true, canClose: true },
  not_interested: { label: "غير مهتم", note: "غير مهتم", needsTime: false },
  wrong_number: { label: "الرقم غلط", note: "الرقم غلط أو مش شغال", needsTime: false },
  subscribed: { label: "اشترك ودفع", note: "تم الاشتراك", needsTime: false },
};

// After "مردش": twice on the first day, once the next day at a different hour, a last try
// two days later (day 4), then we suggest closing (null).
export function nextTry(i: Pick<WorkItem, "attempts" | "triesToday" | "recentDays">, now: Date): Date | null {
  const day = dayKey(now);
  const m = cairoMinutes(now);
  if (i.recentDays >= 2 || i.attempts + 1 >= MAX_TOTAL_TRIES) return null;
  if (i.recentDays === 0 && i.triesToday === 0 && m < 16 * 60 + 30) return cairoAt(day, Math.min(Math.max(m, START) + 180, 17 * 60 + 40));
  const other = m < 14 * 60 ? 16 * 60 : 11 * 60;
  return cairoAt(addDays(day, i.recentDays === 0 ? 1 : 2), i.triesToday > 0 && i.recentDays === 0 ? 12 * 60 : other);
}

const dayName = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long", timeZone: "UTC" });
export function timePresets(now: Date): { label: string; at: Date }[] {
  const day = dayKey(now);
  const m = cairoMinutes(now);
  const list: { label: string; at: Date }[] = [];
  if (m < 16 * 60) list.push({ label: "بعد ساعتين", at: new Date(now.getTime() + 120 * MIN) });
  const d1 = addDays(day, 1);
  const d3 = addDays(day, 3);
  const n1 = d1 === new Date(Date.parse(`${day}T12:00:00Z`) + DAY).toISOString().slice(0, 10) ? "بكرة" : dayName(d1);
  list.push(
    { label: `${n1} 11 ص`, at: cairoAt(d1, 11 * 60) },
    { label: `${n1} 4 م`, at: cairoAt(d1, 16 * 60) },
    { label: `${dayName(d3)} 12 م`, at: cairoAt(d3, 12 * 60) },
  );
  return list;
}

export const isPast = (d: Date) => d.getTime() < Date.now();
export const inAWeek = () => cairoAt(addDays(dayKey(new Date()), 7), 12 * 60);

// Ready WhatsApp text for a customer who didn't pick up.
export const noAnswerMessage = (name: string) =>
  `أهلاً ${name.trim().split(/\s+/)[0]}، مع حضرتك فريق NeoAI. حاولنا نكلم حضرتك بخصوص الكورس وما لحقناش نوصلك. تحب نكلمك النهارده ولا بكرة، والساعة كام؟`;
