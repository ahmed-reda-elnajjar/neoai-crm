import type { SupabaseClient } from "@supabase/supabase-js";
import type { LeadOverview, Message } from "@/lib/types";

export const CALL_NOTE_PREFIX = "__call__";
export const NOTE_PREFIX = "__note__";

export interface CallEvent {
  at: string;
  note: string;
}

export interface LeadActivity {
  uid: string;
  sales_msgs: number;
  last_sales_msg_at: string | null;
  sales_days: string[];
  calls: CallEvent[];
}

const TZ = "Africa/Cairo";
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

// "2026-12-07" for an instant, in Cairo time (the server runs in UTC).
export function dayKey(d: Date | string) {
  return dayFmt.format(typeof d === "string" ? new Date(d) : d);
}

function fromMessages(uid: string, msgs: Message[]): LeadActivity {
  const calls: CallEvent[] = [];
  const days = new Set<string>();
  let count = 0;
  let last: string | null = null;
  for (const m of msgs) {
    const text = m.text ?? "";
    if (text.startsWith(CALL_NOTE_PREFIX)) {
      calls.push({ at: m.created_at, note: text.slice(CALL_NOTE_PREFIX.length).trim() });
    } else if (m.role === "sales" && !text.startsWith(NOTE_PREFIX)) {
      count++;
      days.add(dayKey(m.created_at));
      if (!last || m.created_at > last) last = m.created_at;
    }
  }
  return { uid, sales_msgs: count, last_sales_msg_at: last, sales_days: [...days], calls };
}

// Sales activity (texts + logged calls) for each lead. Uses the one-query
// crm_lead_activity() function when it's installed, otherwise reads each
// chat separately so the page works before the migration is run.
export async function getActivity(supabase: SupabaseClient, leads: LeadOverview[]) {
  const map = new Map<string, LeadActivity>();
  const { data, error } = await supabase.rpc("crm_lead_activity");
  if (!error && Array.isArray(data)) {
    for (const r of data as LeadActivity[]) {
      map.set(r.uid, {
        uid: r.uid,
        sales_msgs: r.sales_msgs ?? 0,
        last_sales_msg_at: r.last_sales_msg_at,
        sales_days: r.sales_days ?? [],
        calls: Array.isArray(r.calls) ? r.calls : [],
      });
    }
    return map;
  }

  const queue = [...leads];
  const worker = async () => {
    for (let lead = queue.shift(); lead; lead = queue.shift()) {
      const { data: msgs } = await supabase.rpc("crm_lead_messages", { p_uid: lead.uid });
      map.set(lead.uid, fromMessages(lead.uid, (msgs ?? []) as Message[]));
    }
  };
  await Promise.all(Array.from({ length: 12 }, worker));
  return map;
}
