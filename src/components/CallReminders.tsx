"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { cairoAt } from "@/lib/today";
import { dayKey } from "@/lib/activity";
import { formatPhone } from "@/lib/phone";
import { withoutPastEvents } from "@/lib/pastEvents";
import type { LeadOverview, Message } from "@/lib/types";
import { EARLY, readChat, remindersOf, SNOOZE, type DueLead, type Reminder } from "@/lib/reminders";

// "العميل طلب مكالمة الساعة كذا": on every page, a reminder when the hour comes. It goes away by
// itself once the call is logged or the time is moved. Works while the CRM is open in a tab.

const SHOWN = 3;
const hour = (iso: string) => new Date(iso).toLocaleTimeString("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", hour: "numeric", minute: "2-digit" });
function status(at: string, now: number) {
  const m = Math.round((now - Date.parse(at)) / 6e4);
  if (m < 0) return `بعد ${-m} دقيقة`;
  if (m < 5) return "دلوقتي";
  return `فات عليه ${m < 60 ? `${m} دقيقة` : `${Math.floor(m / 60)} س${m % 60 ? ` و${m % 60} د` : ""}`}`;
}

// Kept in the browser: snoozed until, and which reminders already made a sound (once, even with several tabs).
const read = (key: string) => {
  try {
    return Number(localStorage.getItem(key) ?? 0);
  } catch {
    return 0;
  }
};
const write = (key: string, value: number) => {
  try {
    localStorage.setItem(key, String(value));
  } catch {}
};

function putOff(id: string) {
  write(`call-snooze:${id}`, Date.now() + SNOOZE);
  write(`call-rang:${id}`, 0); // rings again
}

function beep() {
  try {
    const ctx = new AudioContext();
    const gain = ctx.createGain();
    gain.gain.value = 0.15;
    gain.connect(ctx.destination);
    [880, 1175].forEach((f, n) => {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      o.connect(gain);
      o.start(ctx.currentTime + n * 0.2);
      o.stop(ctx.currentTime + n * 0.2 + 0.16);
    });
    setTimeout(() => void ctx.close(), 1000);
  } catch {}
}
const canAsk = () => typeof Notification !== "undefined" && Notification.permission === "default";

export function CallReminders({ userId }: { userId: string }) {
  const [due, setDue] = useState<(Reminder & { note: string | null })[]>([]);
  const [now, setNow] = useState(0);
  const [hidden, setHidden] = useState<Set<string>>(new Set()); // minimised; a new one opens it again
  const [ask, setAsk] = useState(false);
  const chats = useRef(new Map<string, { note: string | null; auto: boolean }>());

  useEffect(() => {
    const supabase = createClient();
    let stopped = false;
    const load = async () => {
      const t = Date.now();
      const { data, error } = await supabase
        .rpc("crm_list_leads")
        .select("uid,name,phone,contact_phone,track,followup_at,last_call_at,last_message_at,stage")
        .eq("assigned_agent", userId)
        .eq("needs_followup", true)
        .gte("followup_at", cairoAt(dayKey(new Date(t)), 0).toISOString())
        .lte("followup_at", new Date(t + EARLY).toISOString());
      if (error || stopped) return;
      const list: (Reminder & { note: string | null })[] = [];
      for (const r of remindersOf(withoutPastEvents(data as unknown as (DueLead & LeadOverview)[]))) {
        if (read(`call-snooze:${r.id}`) > t) continue;
        let chat = chats.current.get(r.id);
        if (!chat) {
          const { data: msgs, error: failed } = await supabase.rpc("crm_lead_messages", { p_uid: r.uid, p_limit: 1000 });
          chat = readChat((msgs ?? []) as Message[]);
          if (!failed) chats.current.set(r.id, chat);
        }
        if (!chat.auto) list.push({ ...r, note: chat.note });
      }
      if (stopped) return;
      setNow(Date.now());
      setDue(list);
      setAsk(canAsk());
      const fresh = list.filter((r) => !read(`call-rang:${r.id}`));
      if (!fresh.length) return;
      fresh.forEach((r) => write(`call-rang:${r.id}`, t));
      beep();
      if (document.hidden && typeof Notification !== "undefined" && Notification.permission === "granted") {
        for (const r of fresh.slice(0, SHOWN)) {
          try {
            const n = new Notification(`ميعاد مكالمة ${r.name} الساعة ${hour(r.at)}`, { body: r.note ?? "", tag: r.id });
            n.onclick = () => window.focus();
          } catch {} // phones only allow this from a service worker
        }
      }
    };
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 60_000);
    const back = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      stopped = true;
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [userId]);

  function snooze(r: Reminder) {
    putOff(r.id);
    setDue((l) => l.filter((x) => x.id !== r.id));
  }

  if (!due.length) return null;
  if (due.every((r) => hidden.has(r.id))) {
    return (
      <button
        dir="rtl"
        onClick={() => setHidden(new Set())}
        className="fixed z-40 bottom-20 md:bottom-4 left-4 md:left-[108px] rounded-full bg-[var(--navy)] text-white px-4 py-2 text-[13px] font-bold shadow-lg"
      >
        ⏰ {due.length} مكالمة في ميعادها
      </button>
    );
  }
  return (
    <section
      dir="rtl"
      aria-label="مكالمات ميعادها جه"
      className="fixed z-40 bottom-20 md:bottom-4 inset-x-3 md:inset-x-auto md:left-[108px] md:w-[380px] rounded-2xl bg-white border-2 border-[var(--accent)] shadow-[0_10px_40px_rgba(11,20,51,.3)] overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 bg-[var(--navy)] text-white px-4 py-2">
        <h2 role="status" className="text-[14px] font-bold">
          ⏰ {due.length === 1 ? "ميعاد مكالمة عميل" : `${due.length} عملاء ميعاد مكالمتهم جه`}
        </h2>
        <button onClick={() => setHidden(new Set(due.map((r) => r.id)))} className="text-[13px] font-semibold underline underline-offset-2 py-1">
          صغّر
        </button>
      </div>
      <ul className="divide-y divide-gray-100 max-h-[45vh] overflow-y-auto">
        {due.slice(0, SHOWN).map((r) => (
          <li key={r.id} className="px-4 py-3 flex flex-col gap-2">
            <div>
              <div className="flex justify-between gap-3 text-[14px] font-semibold text-[var(--navy)]">
                <span className="truncate">{r.name}</span>
                <span className="shrink-0 tabular-nums">{hour(r.at)}</span>
              </div>
              <div className="text-[12.5px] text-gray-700">
                {status(r.at, now)}
                {r.track && ` · ${r.track}`}
              </div>
              {r.note && <div className="text-[13px] text-gray-900 mt-1 line-clamp-2">«{r.note}»</div>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* A full load: the inbox picks its open chat only when it starts. Opening puts the reminder off, so it doesn't cover the chat; it comes back if no call is logged. */}
              <a href={`/inbox?uid=${encodeURIComponent(r.uid)}`} onClick={() => putOff(r.id)} className="rounded-xl bg-[var(--accent)] text-[var(--navy)] px-4 py-2 text-[13.5px] font-bold">
                افتح العميل
              </a>
              {r.phone && (
                <a href={`tel:+${r.phone}`} dir="ltr" className="text-[13px] font-semibold text-[var(--navy)] tabular-nums px-1 py-2">
                  {formatPhone(r.phone)}
                </a>
              )}
              <button onClick={() => snooze(r)} className="ms-auto text-[12.5px] font-semibold text-gray-700 px-1 py-2">
                فكرني بعد 10 دقايق
              </button>
            </div>
          </li>
        ))}
      </ul>
      {due.length > SHOWN && <p className="px-4 py-2 text-[12.5px] text-gray-700 border-t border-gray-100">و{due.length - SHOWN} كمان بعد دول.</p>}
      {ask && (
        <button
          onClick={() => void Notification.requestPermission().then(() => setAsk(false))}
          className="w-full px-4 py-2.5 text-[12.5px] font-semibold text-[var(--navy)] border-t border-gray-100 text-right"
        >
          شغّل إشعارات المتصفح، عشان الريمايندر يوصلك وأنت في برنامج تاني
        </button>
      )}
    </section>
  );
}
