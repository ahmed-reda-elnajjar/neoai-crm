import type { LeadOverview, Message } from "@/lib/types";
import { CALL_NOTE_PREFIX, NOTE_PREFIX } from "@/lib/activity";
import { leadPhone } from "@/lib/phone";

// When a reminder for an agreed call shows, and for which customers. Pure functions only.

const MIN = 6e4;
export const EARLY = 5 * MIN; // shows this long before the hour, so the salesperson is ready
export const SNOOZE = 10 * MIN;

export type DueLead = Pick<LeadOverview, "uid" | "name" | "phone" | "contact_phone" | "track" | "followup_at" | "last_call_at" | "stage">;
export type Reminder = { id: string; uid: string; name: string; phone: string | null; track: string | null; at: string };

// Called at or after the agreed hour = done, even if the follow-up mark is still on.
export function remindersOf(leads: DueLead[]): Reminder[] {
  const people = new Map<string, Reminder>(); // two records of one person = one reminder
  for (const l of leads) {
    if (!l.followup_at || l.stage === "confirmed" || l.stage === "lost") continue;
    if (l.last_call_at && Date.parse(l.last_call_at) >= Date.parse(l.followup_at)) continue;
    const phone = leadPhone(l as LeadOverview).phone;
    const key = phone ?? l.uid;
    if (!people.has(key)) people.set(key, { id: `${l.uid}:${l.followup_at}`, uid: l.uid, name: l.name || "عميل بدون اسم", phone, track: l.track, at: l.followup_at });
  }
  return [...people.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

// What the salesperson wrote on the last call, and whether the time is only the automatic retry
// after "مردش" (set in the same tap as the call). Those are already in the day's plan: no reminder.
export function readChat(messages: Pick<Message, "text" | "created_at">[]): { note: string | null; auto: boolean } {
  const last = (prefix: string) => messages.filter((m) => m.text?.startsWith(prefix)).at(-1);
  const call = last(CALL_NOTE_PREFIX);
  if (!call) return { note: null, auto: false };
  const note = call.text.slice(CALL_NOTE_PREFIX.length).replace(/\n*\s*—\s*[^\n—]+\s*$/, "").trim();
  const tag = last(NOTE_PREFIX);
  const auto = note.startsWith("لم يتم الرد") && !!tag && Math.abs(Date.parse(tag.created_at) - Date.parse(call.created_at)) < MIN;
  return { note: note || null, auto };
}
