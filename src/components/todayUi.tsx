"use client";

import { useSyncExternalStore } from "react";
import { isLate, KINDS, minutesLate, type Kind, type Task } from "@/lib/today";

// Shared by "شغلي النهارده" and the task list pinned in the inbox.

// One colour per priority, always next to its label.
export const TONE: Record<Kind, { solid: string; soft: string; border: string }> = {
  reply: { solid: "bg-red-600 text-white", soft: "bg-red-50", border: "border-red-600" },
  new: { solid: "bg-violet-700 text-white", soft: "bg-violet-50", border: "border-violet-700" },
  pay: { solid: "bg-orange-700 text-white", soft: "bg-orange-50", border: "border-orange-600" },
  warm: { solid: "bg-teal-700 text-white", soft: "bg-white", border: "border-teal-600" },
  due: { solid: "bg-blue-700 text-white", soft: "bg-white", border: "border-blue-700" },
  old: { solid: "bg-slate-600 text-white", soft: "bg-white", border: "border-slate-500" },
  event: { solid: "bg-gray-200 text-gray-800", soft: "bg-white", border: "border-gray-300" },
};
export const LABEL = Object.fromEntries(KINDS.map((k) => [k.key, k.label])) as Record<Kind, string>;

export const when = (iso: string | Date) =>
  new Date(iso).toLocaleString("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", weekday: "short", day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" });
export const hour = (iso: string) => new Date(iso).toLocaleTimeString("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", hour: "numeric", minute: "2-digit" });
export const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("ar-EG-u-nu-latn", { timeZone: "UTC", day: "numeric", month: "numeric" });
export const weekdayOf = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("ar-EG-u-nu-latn", { timeZone: "UTC", weekday: "long", day: "numeric", month: "numeric" });
export const span = (min: number) => (min < 60 ? `${min} دقيقة` : `${Math.floor(min / 60)} س${min % 60 ? ` و${min % 60} د` : ""}`);

// A clock that ticks every 15 seconds (0 on the server, so times render only in the browser).
let clock = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  const timer = setInterval(() => {
    clock = Date.now();
    listeners.forEach((l) => l());
  }, 15_000);
  return () => {
    clearInterval(timer);
    listeners.delete(fn);
  };
};
export const useNow = () =>
  useSyncExternalStore(
    subscribe,
    () => (clock ||= Date.now()),
    () => 0,
  );

export function Due({ task, now }: { task: Task; now: number }) {
  const m = minutesLate(task, now);
  if (isLate(task, now)) return <span className="text-[12.5px] font-bold text-[var(--danger)]">متأخر {span(m)}</span>;
  return <span className="text-[12.5px] text-gray-700">{m >= 0 ? "دلوقتي" : `بعد ${span(-m)}`}</span>;
}
