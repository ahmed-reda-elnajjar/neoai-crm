import type { SupabaseClient } from "@supabase/supabase-js";
import type { LeadOverview, Message } from "@/lib/types";
import { dayKey, NOTE_PREFIX } from "@/lib/activity";
import { getsNew, inPlan, targetOn } from "@/lib/targets";
import { PRICE, type ActivityRow, type Kind, type PlanRow, type Rep, type Signal } from "@/lib/today";

// Reads for "شغلي النهارده". Uses the functions from 20261224_crm_day_plan.sql when they are
// installed; before that, works from the existing ones and the plan stays in the browser.

type Rpc = (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

// The API returns at most 1,000 rows per request, and the customer list is close to that.
export async function allRows<T>(page: Rpc): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

const FORM = /^(\[طلب تسجيل من الموقع\]|مرحباً NeoAI، سجلت)/;
const RECENT = 4 * 864e5;

export function signalOf(uid: string, msgs: Message[], today: string): Signal {
  const s: Signal = { uid, last_customer_at: null, last_customer_text: null, last_touch_at: null, first_touch_today: null, asks_price: false };
  for (const m of msgs) {
    const text = m.text ?? "";
    if (m.role === "sales" && !text.startsWith(NOTE_PREFIX)) {
      s.last_touch_at = m.created_at;
      s.asks_price = false;
      if (!s.first_touch_today && dayKey(m.created_at) === today) s.first_touch_today = m.created_at;
    } else if (m.role === "user" && !FORM.test(text)) {
      s.last_customer_at = m.created_at;
      s.last_customer_text = text.slice(0, 240);
      if (PRICE.test(text)) s.asks_price = true;
    }
  }
  return s;
}

export async function getSignals(supabase: SupabaseClient, leads: LeadOverview[], activity: ActivityRow[], now: Date): Promise<Signal[]> {
  try {
    return await allRows<Signal>((a, b) => supabase.rpc("crm_today_signals").range(a, b));
  } catch {
    const today = dayKey(now);
    // Older chats: the last logged call (or first contact) is close enough; recent ones are read in full.
    const act = new Map(activity.map((r) => [r.uid, r]));
    const out: Signal[] = [];
    const recent: LeadOverview[] = [];
    for (const l of leads) {
      const last = act.get(l.uid)?.call_log.at(-1)?.at ?? act.get(l.uid)?.first_contact_at ?? null;
      if ([l.last_message_at, last].some((d) => d && now.getTime() - Date.parse(d) < RECENT)) recent.push(l);
      else out.push({ uid: l.uid, last_customer_at: null, last_customer_text: null, last_touch_at: last, first_touch_today: null, asks_price: false });
    }
    const worker = async () => {
      for (let l = recent.pop(); l; l = recent.pop()) {
        const { data } = await supabase.rpc("crm_lead_messages", { p_uid: l.uid, p_limit: 1000 });
        out.push(signalOf(l.uid, (data ?? []) as Message[], today));
      }
    };
    await Promise.all(Array.from({ length: 16 }, worker));
    return out;
  }
}

export async function getReps(supabase: SupabaseClient, leads: LeadOverview[], activity: ActivityRow[], now: Date, isManager: boolean): Promise<Rep[]> {
  const day = dayKey(now);
  const finish = (list: Omit<Rep, "target">[]) =>
    list
      .filter((r) => inPlan(r.name))
      .map((r) => ({ ...r, active: r.active && getsNew(r.name), target: targetOn(r.name, day) }))
      .sort((a, b) => b.target - a.target || a.name.localeCompare(b.name));
  const { data, error } = await supabase.rpc("crm_today_team");
  if (!error) {
    const rows = (data ?? []) as { user_id: string; name: string; active: boolean; open_leads: number }[];
    return finish(rows.map((r) => ({ id: r.user_id, name: r.name, active: r.active, open: Number(r.open_leads) })));
  }
  const { data: agents } = await supabase.rpc("crm_list_agents");
  const callers = new Set(activity.flatMap((r) => r.call_log.filter((c) => now.getTime() - Date.parse(c.at) < 14 * 864e5).map((c) => c.by)));
  const open = (id: string) => leads.filter((l) => l.assigned_agent === id && l.stage !== "confirmed" && l.stage !== "lost").length;
  return finish(
    ((agents ?? []) as { user_id: string; name: string; role: string }[])
      .filter((a) => a.role === "agent")
      .map((a) => ({ id: a.user_id, name: a.name, active: !isManager || callers.has(a.name), open: isManager ? open(a.user_id) : Infinity })),
  );
}

// Saved plans per salesperson, or null when the table isn't installed yet.
export async function getPlans(supabase: SupabaseClient, day: string): Promise<Map<string, PlanRow[]> | null> {
  const { data, error } = await supabase.rpc("crm_day_plan", { p_day: day });
  if (error) return null;
  const map = new Map<string, PlanRow[]>();
  for (const r of (data ?? []) as { agent_id: string; person_key: string; kind: Kind; slot_at: string }[]) {
    map.set(r.agent_id, [...(map.get(r.agent_id) ?? []), { key: r.person_key, kind: r.kind, at: r.slot_at }]);
  }
  return map;
}
