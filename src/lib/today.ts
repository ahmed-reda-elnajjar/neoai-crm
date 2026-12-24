import type { LeadOverview } from "@/lib/types";
import { leadPhone } from "@/lib/phone";
import { dayKey } from "@/lib/activity";

// "شغلي النهارده": turns the customer list into one ordered work queue, so a salesperson
// never has to choose who to call next. Pure functions only (no database access).

export const CALLS_TARGET = 30; // logged calls per salesperson per day
export const MAX_ATTEMPTS = 4; // no-answer attempts before we suggest closing
const GAP_DAYS = [0, 1, 2, 3]; // days to wait after the 1st, 2nd, 3rd logged call
const EVENT = /free event/i;

export type CallEntry = { at: string; by: string | null; note: string | null };
export type ActivityRow = {
  uid: string;
  created_at: string;
  sales_msgs: number;
  customer_msgs: number;
  call_log: CallEntry[];
};

export type Bucket = "pay" | "due" | "unread" | "fresh" | "retry" | "event";
export const BUCKETS: { key: Bucket; label: string; hint: string }[] = [
  { key: "pay", label: "قال هيدفع أو يحجز", hint: "ومفيش اشتراك متسجل لسه" },
  { key: "due", label: "ميعاد متابعته جه", hint: "النهارده أو متأخر" },
  { key: "unread", label: "باعت رسالة محدش فتحها", hint: "رد عليه الأول" },
  { key: "fresh", label: "محدش كلمه خالص", hint: "الأحدث الأول" },
  { key: "retry", label: "محتاج محاولة تانية", hint: "اتكلم قبل كده ومفيش ميعاد متسجل" },
  { key: "event", label: "سجل في الإيفنت المجاني بس", hint: "بعد ما تخلص اللي فوق" },
];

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
  bucket: Bucket;
  dueAt: string | null;
  createdAt: string;
  attempts: number;
  lastCall: CallEntry | null;
  unread: number;
  agentId: string | null;
  agentName: string | null;
  otherAgents: string[]; // same phone, handled by someone else too
  brief: string | null;
};

// What the customer promised, read from the salesperson's own call note.
const PAY = /(هتدفع|هيدفع|ادفع|أدفع|ديبوز|هيحجز|هتحجز|يحجز|هتحول|هيحول|هيشترك|هتشترك)/;
const NOT_PAY = /(لو اشت|غالي|مش هي|مش هت|بعد رمضان|العمليات)/;
export const promisedToPay = (note: string | null | undefined) => !!note && PAY.test(note) && !NOT_PAY.test(note);

const field = (notes: string | null, label: string) => {
  const hit = [...(notes ?? "").matchAll(new RegExp(`${label}: ([^\\n]+)`, "g"))].pop();
  return hit ? hit[1].trim() : null;
};

const PAY_WINDOW_DAYS = 21;

export function buildQueue(leads: LeadOverview[], activity: ActivityRow[], now: Date): WorkItem[] {
  const act = new Map(activity.map((a) => [a.uid, a]));
  const today = dayKey(now);
  const nowMs = now.getTime();

  // One person = one card, even when the form and WhatsApp created two records.
  const people = new Map<string, LeadOverview[]>();
  for (const l of leads) {
    const k = leadPhone(l).phone ?? l.uid;
    const list = people.get(k);
    if (list) list.push(l);
    else people.set(k, [l]);
  }

  const items: WorkItem[] = [];
  for (const [key, recs] of people) {
    if (recs.some((r) => r.stage === "confirmed" || r.stage === "lost")) continue;
    const latest = (a: string | null, b: string | null) => (b ?? "").localeCompare(a ?? "");
    const main = [...recs].sort((a, b) => b.message_count - a.message_count || latest(a.last_message_at, b.last_message_at))[0];
    const calls = recs.flatMap((r) => act.get(r.uid)?.call_log ?? []).sort((a, b) => a.at.localeCompare(b.at));
    const lastCall = calls.at(-1) ?? null;
    const unread = recs.reduce((n, r) => n + (r.unread_count || 0), 0);
    const texted = recs.some((r) => (act.get(r.uid)?.sales_msgs ?? 0) > 0);
    const flagged = recs.filter((r) => r.needs_followup);
    const dueAt = flagged.map((r) => r.followup_at).filter(Boolean).sort().at(-1) ?? null;
    const createdAt = recs.map((r) => r.created_at).sort()[0];
    const calledToday = !!lastCall && dayKey(lastCall.at) === today;

    let bucket: Bucket | null = null;
    if (flagged.length && dueAt && dayKey(dueAt) > today) bucket = null; // agreed on a later day
    else if (dueAt && dayKey(dueAt) === today && new Date(dueAt).getTime() > nowMs && calledToday) bucket = null; // later today
    else if (promisedToPay(lastCall?.note) && !calledToday && nowMs - new Date(lastCall!.at).getTime() < PAY_WINDOW_DAYS * 864e5) bucket = "pay";
    else if (flagged.length) bucket = "due";
    else if (unread > 0 && recs.some((r) => (act.get(r.uid)?.customer_msgs ?? 0) > 0)) bucket = "unread";
    else if (recs.every((r) => EVENT.test(r.track ?? "")) && !calls.length) bucket = "event";
    else if (!calls.length && !texted) bucket = "fresh";
    else if (!calls.length) bucket = "retry"; // only texted so far
    else {
      const gap = GAP_DAYS[Math.min(calls.length, GAP_DAYS.length - 1)];
      const next = dayKey(new Date(new Date(lastCall!.at).getTime() + gap * 864e5));
      bucket = !calledToday && next <= today ? "retry" : null;
    }
    if (!bucket) continue;

    const notes = recs.map((r) => r.notes).filter(Boolean).join("\n");
    const { phone } = leadPhone(main);
    const agents = [...new Set(recs.map((r) => r.assigned_agent_name).filter(Boolean) as string[])];
    items.push({
      key,
      uid: main.uid,
      uids: recs.map((r) => r.uid),
      name: main.name || recs.find((r) => r.name)?.name || "عميل بدون اسم",
      phone,
      track: main.track ?? recs.find((r) => r.track)?.track ?? null,
      stage: main.stage,
      job: field(notes, "الوظيفة"),
      attend: field(notes, "الحضور"),
      need: field(notes, "محتاج الكورس عشان"),
      bucket,
      dueAt,
      createdAt,
      attempts: calls.length,
      lastCall,
      unread,
      agentId: main.assigned_agent,
      agentName: main.assigned_agent_name,
      otherAgents: agents.filter((a) => a !== main.assigned_agent_name),
      brief: main.next_action || main.sales_brief || null,
    });
  }

  const rank = new Map(BUCKETS.map((b, i) => [b.key, i]));
  return items.sort((a, b) => {
    const r = rank.get(a.bucket)! - rank.get(b.bucket)!;
    if (r) return r;
    if (a.bucket === "due") return (b.dueAt ?? "").localeCompare(a.dueAt ?? ""); // recent promises are warmer
    if (a.bucket === "pay") return b.lastCall!.at.localeCompare(a.lastCall!.at);
    if (a.bucket === "retry") return a.attempts - b.attempts || b.createdAt.localeCompare(a.createdAt);
    return b.createdAt.localeCompare(a.createdAt);
  });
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

const skipFriday = (d: Date) => {
  if (d.getDay() === 5) d.setDate(d.getDate() + 1);
  return d;
};
const at = (from: Date, days: number, hour: number) => {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return skipFriday(d);
};

// When to try again after "مردش" (browser local time). `attempts` = calls logged before this one.
// Null = enough attempts, suggest closing.
export function nextTry(attempts: number, now: Date): Date | null {
  const done = attempts + 1;
  if (done >= MAX_ATTEMPTS) return null;
  if (done === 1) return now.getHours() < 14 ? at(now, 0, 17) : at(now, 1, 11);
  return at(now, done === 2 ? 2 : 3, now.getHours() < 14 ? 16 : 12); // a different time of day
}

export function timePresets(now: Date): { label: string; at: Date }[] {
  const list: { label: string; at: Date }[] = [];
  const h = now.getHours();
  if (h < 19) list.push({ label: "بعد ساعتين", at: new Date(now.getTime() + 2 * 36e5) });
  if (h < 17) list.push({ label: "النهارده 7 م", at: at(now, 0, 19) });
  const name = (d: Date) => (d.getDate() === at(now, 1, 0).getDate() && now.getDay() !== 4 ? "بكرة" : d.toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long" }));
  const t1 = at(now, 1, 11);
  const t2 = at(now, 1, 17);
  list.push({ label: `${name(t1)} 11 ص`, at: t1 }, { label: `${name(t2)} 5 م`, at: t2 });
  const t3 = at(now, 3, 12);
  list.push({ label: `${t3.toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long" })} 12 م`, at: t3 });
  return list;
}

export const isPast = (d: Date) => d.getTime() < Date.now();
export const inAWeek = () => skipFriday(new Date(Date.now() + 7 * 864e5));

// Ready WhatsApp text for a customer who didn't pick up.
export const noAnswerMessage = (name: string) =>
  `أهلاً ${name.trim().split(/\s+/)[0]}، مع حضرتك فريق NeoAI. حاولنا نكلم حضرتك بخصوص الكورس وما لحقناش نوصلك. تحب نكلمك النهارده ولا بكرة، والساعة كام؟`;
