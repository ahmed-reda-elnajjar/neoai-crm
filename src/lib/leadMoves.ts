// A customer changed hands. LateLeads (mounted once per page for salespeople) hears it from the
// database and passes it on, so every open list can drop the customer without waiting for its next refresh.
export type LeadMove = { uid: string; mine: boolean };
const EVENT = "crm-lead-moved";

export const announceMove = (move: LeadMove) => window.dispatchEvent(new CustomEvent(EVENT, { detail: move }));

export function onLeadMove(fn: (move: LeadMove) => void) {
  const listener = (e: Event) => fn((e as CustomEvent<LeadMove>).detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
