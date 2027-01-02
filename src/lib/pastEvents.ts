import { leadPhone } from "@/lib/phone";
import type { LeadOverview } from "@/lib/types";

// Free events that are over: everyone who registered leaves the work screens, whoever owns them.
// Nothing is deleted. They come back by themselves when they write to us (or anyone writes to
// them) after `since`, or when they register for a course, which replaces the event in `track`.
// To show an event's people again, remove its line.
const PAST_EVENTS = [{ track: "AI in Sales & Marketing — Free Event", since: "2027-01-02T20:00:00Z" }];

type Row = Pick<LeadOverview, "uid" | "track" | "last_message_at">;

export function isPastEvent(l: Pick<LeadOverview, "track" | "last_message_at">) {
  const e = PAST_EVENTS.find((x) => x.track === l.track);
  return !!e && !(l.last_message_at && Date.parse(l.last_message_at) > Date.parse(e.since));
}

// Splits a customer list. The same person's second record (WhatsApp chat with no course, from
// before `since`) goes with the event one.
export function splitPastEvents<T extends Row>(leads: T[]): { work: T[]; past: T[] } {
  const key = (l: T) => leadPhone(l as unknown as LeadOverview).phone ?? l.uid;
  const gone = new Set(leads.filter(isPastEvent).map(key));
  const isPast = (l: T) =>
    isPastEvent(l) ||
    (!l.track && gone.has(key(l)) && isPastEvent({ track: PAST_EVENTS[0].track, last_message_at: l.last_message_at }));
  return { work: leads.filter((l) => !isPast(l)), past: leads.filter(isPast) };
}

export const withoutPastEvents = <T extends Row>(leads: T[] | null | undefined) => splitPastEvents(leads ?? []).work;
