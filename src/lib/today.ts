import type { LeadOverview } from "@/lib/types";
import { leadPhone } from "@/lib/phone";
import { dayKey } from "@/lib/activity";
import { isTraining } from "@/lib/targets";

// "شغلي النهارده": turns the customer list into one timed plan per salesperson, so nobody
// has to choose who to call next. Pure functions only (no database access).

// How many tasks a day each salesperson gets is in targets.ts; urgent chats come on top.
const START = 10 * 60; // working day, minutes after midnight, Cairo
const END = 18 * 60;
const BREAK = [13 * 60 + 30, 14 * 60] as const;
export const REPLY_MINUTES = 15; // a new chat or a waiting customer
const GRACE_MINUTES = 5; // after the slot, before a task counts as late

// A customer who doesn't pick up: 6 calls in the first week (twice on day 1, then day 2, day 4,
// and twice on day 6), each at a different hour. Then the week is closed as "not interested",
// and they get one call a week later, two weeks later and three weeks later.
export const WEEK_TRIES = 6;
export const TRY_DAYS = [1, 1, 2, 4, 6, 6];
export const REVIVE_DAYS = [7, 14, 21];
export const MIN_WEEK_CALLS = 3;
const CLOSED_WEEK = /اتقفل أسبوعه/; // written in the call note that closes the week
export const closeNote = (calls: number) => `غير مهتم: كلمته ${calls} مرات ومردش. اتقفل أسبوعه`;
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
  last_touch_by?: string | null;
  first_touch_today: string | null;
  asks_price: boolean;
};

export type Kind = "reply" | "new" | "pay" | "warm" | "due" | "old" | "event";
export const KINDS: { key: Kind; label: string; min: number }[] = [
  // `min` = how many of the day's 30 are kept for this kind (scaled for other targets) when there are enough customers.
  { key: "reply", label: "ردود عملاء", min: 30 },
  // Nobody has contacted them yet, whether they came today or days ago: all of them go in before any follow-up.
  { key: "new", label: "عملاء جداد", min: 30 },
  { key: "pay", label: "دفع", min: 5 },
  { key: "warm", label: "مهتمين", min: 6 },
  { key: "due", label: "متابعة", min: 7 },
  { key: "old", label: "متابعة قديمة", min: 4 },
  { key: "event", label: "إيفنت مجاني", min: 0 },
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
  urgent: boolean; // answer within 15 minutes
  reason: string;
  waitingSince: string | null; // when the customer started waiting for us
  dueAt: string | null;
  agreed: boolean; // dueAt was picked by a person (the customer asked for it), not the automatic retry after "مردش"
  createdAt: string;
  attempts: number;
  triesToday: number;
  weekCalls: number; // calls in the last 7 days
  streak: number; // calls in a row without an answer, in the current round
  streakDay: string | null; // the day that round started
  revive: number | null; // closed for not answering: weekly calls already made since
  lastCall: CallEntry | null;
  lastTouch: string | null;
  firstTouchToday: string | null;
  lastText: string | null; // the customer's last message
  agentId: string | null;
  agentName: string | null;
  foreign: boolean; // an old follow-up that is another salesperson's work (rule in buildPeople)
  otherAgents: string[]; // same phone, handled by someone else too
  brief: string | null;
};
export type PlanRow = { key: string; kind: Kind; at: string };
export type Rep = { id: string; name: string; active: boolean; open: number; target: number };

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
const plusDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
export const isDayOff = (day: string) => weekday(day) === 5;
function addDays(day: string, n: number) {
  const d = plusDays(day, n);
  return isDayOff(d) ? plusDays(d, 1) : d;
}

// ---- Who needs what ----

// What the customer promised, read from the salesperson's own call note.
const PAY = /(هتدفع|هيدفع|ادفع|أدفع|ديبوز|هيحجز|هتحجز|يحجز|هتحول|هيحول|هيشترك|هتشترك)/;
const NOT_PAY = /(لو اشت|غالي|مش هي|مش هت|بعد رمضان|العمليات)/;
const promisedToPay = (note: string | null | undefined) => !!note && PAY.test(note) && !NOT_PAY.test(note);
export const PRICE = /(سعر|بكام|بكم|تكلف|الدفع|ادفع|أدفع|تقسيط|قسط|احجز|أحجز|خصم|price|cost)/i;

const NO_ANSWER =
  /(مردش|مردتش|مرديتش|(مش|ما) ?ب[يت]رد|م[بـ]يردش|مبتردش|بدون رد|لم يتم الرد|لم يرد|لا يرد|no ?answer|مقفول|مغلق|ب[يت]كنسل|غير متاح|مش ب[يت]رن|لا يمكن الاتصال|^بعت(له|لها) واتس)/i;
const WARM = /(مهتم|عجب|هيفكر|هتفكر|هيشوف|هتشوف|هيرد|هترد|عايز|محتاج|حابب|حابه)/;

// When the next try is due after `streak` unanswered calls (null = the week is finished).
function tryAfter(streak: number, startDay: string, last: Date): Date | null {
  if (streak >= WEEK_TRIES) return null;
  const day = dayKey(last);
  const m = cairoMinutes(last);
  const target = plusDays(startDay, TRY_DAYS[streak] - 1);
  if (target <= day) {
    if (m < 16 * 60 + 30) return cairoAt(day, Math.min(Math.max(m, START) + 180, 17 * 60 + 40)); // same day, later
    return cairoAt(addDays(day, 1), 11 * 60);
  }
  return cairoAt(isDayOff(target) ? plusDays(target, 1) : target, m < 14 * 60 ? 16 * 60 : 11 * 60);
}

const field = (notes: string, label: string) => {
  const hit = [...notes.matchAll(new RegExp(`${label}: ([^\\n]+)`, "g"))].pop();
  return hit ? hit[1].trim() : null;
};
const max = (v: (string | null | undefined)[]) =>
  v
    .filter((x): x is string => !!x)
    .sort((a, b) => Date.parse(a) - Date.parse(b))
    .at(-1) ?? null;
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
    const warmStage = recs.some((r) => r.stage === "interested" || r.stage === "negotiating");

    // The current round of unanswered calls: counted back from the last call, no gap over 10 days.
    let streak = 0;
    let streakDay: string | null = null;
    for (let n = calls.length - 1, next = t; n >= 0; n--) {
      const c = calls[n];
      if (!NO_ANSWER.test(c.note ?? "") || CLOSED_WEEK.test(c.note ?? "") || next - ms(c.at) > 10 * DAY) break;
      streak++;
      streakDay = dayKey(c.at);
      next = ms(c.at);
    }
    const closing = calls.findLastIndex((c) => CLOSED_WEEK.test(c.note ?? ""));
    const revive = closing >= 0 && !recs.some((r) => r.stage === "confirmed") && recs.some((r) => r.stage === "lost") ? calls.length - 1 - closing : null;

    let kind: Kind | null = null;
    let reason = "";
    let urgent = false;
    let waitingSince: string | null = null;
    if (waiting && t - ms(lastCustomer) < 3 * DAY && (!closed || revive !== null) && (!eventOnly || price)) {
      [kind, urgent, waitingSince] = ["reply", true, lastCustomer];
      reason = price ? "سأل عن السعر ومحدش من السيلز رد" : "بعت رسالة ومحدش من السيلز رد";
    } else if (revive !== null) {
      const on = revive < REVIVE_DAYS.length ? addDays(dayKey(calls[closing].at), REVIVE_DAYS[revive]) : null;
      if (on && on <= today && !touchedToday) [kind, reason] = ["old", `مكالمة أسبوعية ${revive + 1} من ${REVIVE_DAYS.length} بعد ما اتقفل`];
    } else if (closed) kind = null;
    else if (!lastTouch && !eventOnly) {
      urgent = t - ms(createdAt) < 2 * DAY;
      waitingSince = urgent ? createdAt : null;
      [kind, reason] = ["new", urgent ? "عميل جديد، محدش كلمه" : "محدش كلمه من يوم ما سجل"];
    } else if (later)
      kind = null; // agreed on another day
    else if (price && t - ms(lastCustomer) < 30 * DAY) [kind, reason] = ["pay", "سأل عن السعر أو الدفع ومحدش رجعله"];
    else if (promisedToPay(lastCall?.note) && !touchedToday && t - ms(lastCall!.at) < 21 * DAY) [kind, reason] = ["pay", "قال هيدفع أو يحجز"];
    else if (touchedToday && !dueAt) kind = null;
    else if (eventOnly && !calls.length) [kind, reason] = ["event", "سجل في الإيفنت المجاني بس"];
    else {
      const next = streak && streakDay ? tryAfter(streak, streakDay, new Date(lastCall!.at)) : null;
      const quiet = ms(max([lastTouch, dueAt]));
      const wait = [1, 1, 1, 2][Math.min(calls.length, 3)]; // at least 3 calls in the first week
      const ready = dueAt || (streak ? !next || dayKey(next) <= today : dayKey(new Date(ms(lastTouch) + wait * DAY)) <= today);
      if (ready) {
        const warm = !streak && (warmStage || (WARM.test(lastCall?.note ?? "") && !/(غير|مش) مهتم/.test(lastCall?.note ?? "")));
        if (warm) [kind, reason] = ["warm", "رد علينا وكان مهتم"];
        else if (t - quiet > 7 * DAY) [kind, reason] = ["old", "محدش تابعه من أكتر من أسبوع"];
        else
          [kind, reason] = [
            "due",
            streak >= WEEK_TRIES
              ? `مردش ${streak} مرات`
              : streak
                ? `مردش، الرنة رقم ${streak + 1} من ${WEEK_TRIES}`
                : calls.length
                  ? "متابعة بعد آخر مكالمة"
                  : "اتبعتله رسالة، محتاج مكالمة",
          ];
        if (dueAt) reason += dayKey(dueAt) < today ? "، وميعاده فات" : "، وميعاده النهارده";
      }
    }

    const notes = recs
      .map((r) => r.notes)
      .filter(Boolean)
      .join("\n");
    const agents = [...new Set(recs.map((r) => r.assigned_agent_name).filter(Boolean) as string[])];
    // Two records of one person, only one of them assigned: the customer belongs to that salesperson.
    const owner = main.assigned_agent ? main : (recs.find((r) => r.assigned_agent) ?? main);
    const mine = owner.assigned_agent_name;
    const workedByMine = calls.some((c) => c.by === mine) || signs.some((s) => s.last_touch_by === mine);
    // Old follow-ups come only from the salesperson's own customers. Someone else's work = nobody owns the
    // customer but a colleague already contacted them, or they were transferred and the new owner hasn't
    // contacted them yet. Waiting customers, new ones and agreed appointments are never held back.
    const foreign = !urgent && (owner.assigned_agent ? kind === "old" && !!owner.transferred_from_name && owner.transferred_from_name !== mine && !workedByMine : !!kind && !!lastTouch);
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
      urgent,
      reason,
      waitingSince,
      dueAt,
      agreed: !!dueAt && (!streak || ms(lastCustomer) > ms(lastCall?.at ?? null)),
      createdAt,
      attempts: calls.length,
      triesToday: calls.filter((c) => dayKey(c.at) === today).length,
      weekCalls: calls.filter((c) => t - ms(c.at) < 7 * DAY).length,
      streak,
      streakDay,
      revive,
      lastCall,
      lastTouch,
      firstTouchToday:
        signs
          .map((s) => s.first_touch_today)
          .filter((x): x is string => !!x)
          .sort((a, b) => ms(a) - ms(b))[0] ?? null,
      lastText: signs.find((s) => s.last_customer_at === lastCustomer)?.last_customer_text ?? null,
      agentId: owner.assigned_agent,
      agentName: owner.assigned_agent_name,
      foreign,
      otherAgents: agents.filter((a) => a !== mine),
      brief: main.next_action || main.sales_brief || null,
    });
  }
  return items;
}

// A chat nobody owns yet gets one salesperson, always the same one, without anyone having to
// coordinate (highest hash wins). Urgent chats are shared between people who are calling;
// the rest go first to whoever has too few customers to fill the day.
export function repFor(i: Pick<WorkItem, "key" | "urgent">, reps: Rep[]): string | null {
  const active = reps.filter((r) => r.active);
  const light = i.urgent ? [] : active.filter((r) => r.open < r.target * 2);
  const pool = light.length ? light : active.length ? active : reps;
  let best: string | null = null;
  let top = -1;
  for (const r of pool) {
    let h = 2166136261;
    for (const ch of i.key + r.id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
    const score = -r.target / Math.log((h + 1) / 4294967297); // more tasks a day -> a bigger share
    if (score > top) [best, top] = [r.id, score];
  }
  return best;
}

// The day's tasks split between the kinds: waiting customers, then each kind's share, then the most important that are left.
function split(sorted: WorkItem[], room: number, target: number, day: string): WorkItem[] {
  // A call the customer asked for today is always in, even when the day is full; then the waiting customers.
  const picked = new Set<WorkItem>(sorted.filter((i) => i.agreed && dayKey(i.dueAt!) === day));
  for (const i of sorted) if (i.urgent && picked.size < room) picked.add(i);
  for (const k of KINDS) {
    for (const i of sorted.filter((x) => x.kind === k.key).slice(0, Math.round((k.min * target) / 30))) if (picked.size < room) picked.add(i);
  }
  for (const i of sorted) if (picked.size < room) picked.add(i);
  return sorted.filter((i) => picked.has(i));
}

// ---- The plan: the day's customers, each with a fixed time ----

export function buildPlan(items: WorkItem[], now: Date, target: number): PlanRow[] {
  const day = dayKey(now);
  // Opened in the middle of the day: customers already handled today count towards the target.
  const room = isTraining(day) ? target : target - items.filter((i) => i.firstTouchToday).length;
  const sorted = items
    .filter((i) => i.kind && !i.firstTouchToday)
    .sort((a, b) => {
      if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
      const r = RANK[a.kind!] - RANK[b.kind!];
      if (r) return r;
      if (a.urgent) return ms(a.waitingSince) - ms(b.waitingSince); // waiting longest first
      if (a.kind === "due" || a.kind === "warm") return ms(b.dueAt) - ms(a.dueAt); // recent promises are warmer
      if (a.kind === "old") return Number(b.revive !== null) - Number(a.revive !== null) || a.attempts - b.attempts || ms(b.createdAt) - ms(a.createdAt);
      return ms(b.createdAt) - ms(a.createdAt);
    });
  const todo = split(sorted, Math.max(room, 0), target, day).slice(0, 60);

  const startAt = Math.max(START, Math.ceil(cairoMinutes(now) / 5) * 5);
  if (startAt >= END) return [];
  const rest = startAt < BREAK[1] ? BREAK[1] - Math.max(BREAK[0], startAt) : 0;
  const gap = Math.min(15, Math.max(5, Math.floor((END - startAt - rest) / (todo.length + 1))));

  // Customers who agreed on an hour today keep that hour; the rest fill the slots in order.
  // An automatic retry after "مردش" keeps its hour only once the never-contacted customers are done.
  const rows: PlanRow[] = [];
  let firstEnd = startAt + gap * todo.filter((i) => i.urgent || i.kind === "new").length;
  if (startAt < BREAK[1] && firstEnd > BREAK[0]) firstEnd += rest;
  const agreed = (i: WorkItem) =>
    !i.urgent && !!i.dueAt && dayKey(i.dueAt) === day && ms(i.dueAt) > now.getTime() && (i.agreed || cairoMinutes(new Date(i.dueAt)) >= firstEnd);
  for (const i of todo.filter(agreed)) rows.push({ key: i.key, kind: i.kind!, at: new Date(i.dueAt!).toISOString() });
  const taken = rows.map((r) => cairoMinutes(new Date(r.at)));
  const queue = todo.filter((i) => !agreed(i));
  for (let m = startAt; m < END && queue.length; m += gap) {
    if (m >= BREAK[0] && m < BREAK[1]) m = BREAK[1];
    if (taken.some((x) => Math.abs(x - m) < gap / 2)) continue;
    // Didn't answer in the morning -> try the afternoon, and the other way round.
    const morning = m < 14 * 60;
    let pick = 0;
    if (!queue[0].urgent && queue[0].kind !== "pay") {
      const p = queue.findIndex((i) => !i.urgent && i.kind === queue[0].kind && (!i.lastCall || cairoMinutes(new Date(i.lastCall.at)) < 14 * 60 !== morning));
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
    const closed = item.stage === "confirmed" || (item.stage === "lost" && item.revive === null);
    const done = !!item.firstTouchToday || closed;
    const wrote = !done && item.kind === "reply" && p.kind !== "reply";
    // The customer asked for another hour after the plan was made: the task moves to it.
    const slot = !done && item.agreed && dayKey(item.dueAt!) === today ? new Date(item.dueAt!).toISOString() : p.at;
    const at = wrote && ms(replyBy(item)) < ms(slot) ? replyBy(item) : slot;
    if (!done) covered.add(p.key);
    tasks.push({
      id: p.key,
      item,
      kind: wrote ? "reply" : p.kind,
      reason: item.reason || "اتجدوله ميعاد جديد",
      at,
      extra: false,
      done,
      onTime: done && (!item.firstTouchToday || ms(item.firstTouchToday) <= ms(at) + GRACE_MINUTES * MIN),
    });
  }
  const planned = new Set(plan.map((p) => p.key));
  for (const i of items) {
    if (i.firstTouchToday && !planned.has(i.key)) {
      // Handled today before the plan was made, or straight from the inbox: it still counts.
      const first = i.attempts <= i.triesToday;
      tasks.push({ id: `${i.key}:done`, item: i, kind: first ? "new" : i.streak ? "due" : "warm", reason: "", at: i.firstTouchToday, extra: false, done: true, onTime: true });
    }
    if (covered.has(i.key) || i.stage === "confirmed" || (i.stage === "lost" && i.revive === null)) continue;
    if (i.urgent && i.kind) {
      tasks.push({ id: `${i.key}:urgent`, item: i, kind: i.kind, reason: i.reason, at: replyBy(i), extra: true, done: false, onTime: false });
    } else if (i.dueAt && dayKey(i.dueAt) === today && ms(i.dueAt) > ms(i.lastTouch) && (i.agreed || planned.has(i.key) || i.firstTouchToday)) {
      const second = i.triesToday > 0;
      tasks.push({
        id: `${i.key}:again`,
        item: i,
        kind: "due",
        reason: second && i.streak && !i.agreed ? `الرنة رقم ${i.streak + 1} من ${WEEK_TRIES}، في وقت مختلف` : "اتفقنا نكلمه النهارده",
        at: new Date(i.dueAt).toISOString(),
        extra: true,
        done: false,
        onTime: false,
      });
    }
  }
  return tasks.sort((a, b) => ms(a.at) - ms(b.at));
}

export const minutesLate = (task: Task, now: number) => (task.done ? 0 : Math.floor((now - ms(task.at)) / MIN));
export const isLate = (task: Task, now: number) => minutesLate(task, now) > GRACE_MINUTES;

// What to do next: someone waiting for a reply right now, otherwise the earliest time.
export function nextTask(tasks: Task[], now: number): Task | undefined {
  const open = tasks.filter((x) => !x.done);
  return open.find((x) => x.item.urgent && x.extra) ?? open.find((x) => x.item.urgent && ms(x.at) <= now) ?? open[0];
}

// ---- Outcomes (what the salesperson taps after a call) ----

export type Outcome = "no_answer" | "interested" | "will_pay" | "price" | "not_interested" | "wrong_number" | "subscribed";
export const OUTCOMES: Record<Outcome, { label: string; note: string; needsTime: boolean; comment: boolean; canClose?: boolean }> = {
  no_answer: { label: "مردش", note: "لم يتم الرد", needsTime: false, comment: false },
  interested: { label: "مهتم، متابعة", note: "مهتم، محتاج متابعة", needsTime: true, comment: true },
  will_pay: { label: "هيدفع أو يحجز", note: "قال هيدفع أو يحجز", needsTime: true, comment: true },
  price: { label: "السعر غالي", note: "السعر غالي عليه", needsTime: true, comment: true, canClose: true },
  not_interested: { label: "غير مهتم", note: "غير مهتم", needsTime: false, comment: true },
  wrong_number: { label: "الرقم غلط", note: "الرقم غلط أو مش شغال", needsTime: false, comment: false },
  subscribed: { label: "اشترك ودفع", note: "تم الاشتراك", needsTime: false, comment: false },
};

// After "مردش": the next call, or null when this was the last one of the week (or a weekly call).
export function nextTry(i: Pick<WorkItem, "streak" | "streakDay" | "revive">, now: Date): Date | null {
  if (i.revive !== null) return null;
  return tryAfter(i.streak + 1, i.streakDay ?? dayKey(now), now);
}
export const reviveDates = (now: Date) => REVIVE_DAYS.map((n) => addDays(dayKey(now), n));

const dayName = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long", timeZone: "UTC" });
export function timePresets(now: Date): { label: string; at: Date }[] {
  const day = dayKey(now);
  const m = cairoMinutes(now);
  const list: { label: string; at: Date }[] = [];
  if (m < 16 * 60) list.push({ label: "بعد ساعتين", at: new Date(now.getTime() + 120 * MIN) });
  const d1 = addDays(day, 1);
  const d3 = addDays(day, 3);
  const n1 = d1 === new Date(Date.parse(`${day}T12:00:00Z`) + DAY).toISOString().slice(0, 10) ? "بكرة" : dayName(d1);
  list.push({ label: `${n1} 11 ص`, at: cairoAt(d1, 11 * 60) }, { label: `${n1} 4 م`, at: cairoAt(d1, 16 * 60) }, { label: `${dayName(d3)} 12 م`, at: cairoAt(d3, 12 * 60) });
  return list;
}

export const isPast = (d: Date) => d.getTime() < Date.now();

// The time of the next call as sent by a form: null when none was picked, "bad" when it isn't a coming time.
export function futureTime(v: unknown): Date | null | "bad" {
  if (v === null || v === undefined || v === "") return null;
  const d = typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) && !isPast(d) ? d : "bad";
}

// Ready WhatsApp text for a customer who didn't pick up.
export const noAnswerMessage = (name: string) =>
  `أهلاً ${name.trim().split(/\s+/)[0]}، مع حضرتك فريق NeoAI. حاولنا نكلم حضرتك بخصوص الكورس وما لحقناش نوصلك. تحب نكلمك النهارده ولا بكرة، والساعة كام؟`;
