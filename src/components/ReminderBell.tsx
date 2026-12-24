"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Task } from "@/lib/today";
import { hour } from "@/components/todayUi";

// Rings when a reminder's time comes: a card on screen, a short sound, and a desktop
// notification if the browser allows it. Works while a CRM page is open.

export function askToNotify() {
  if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission().catch(() => null);
}

function beep() {
  try {
    const ctx = new AudioContext();
    for (const start of [0, 0.35, 0.7]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.15, ctx.currentTime + start);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + 0.25);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + start);
      o.stop(ctx.currentTime + start + 0.3);
    }
    setTimeout(() => void ctx.close(), 1500);
  } catch {}
}

const RUNG = "today-rung";
const CLOSED = "today-rung-closed"; // shared by the plan page and the inbox
const stored = (key: string): string[] => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
  } catch {
    return [];
  }
};

const remember = (key: string, ids: string[]) => {
  try {
    localStorage.setItem(key, JSON.stringify([...stored(key), ...ids].slice(-200)));
  } catch {}
};

export function ReminderBell({ tasks, now, onOpen }: { tasks: Task[]; now: number; onOpen: (t: Task) => void }) {
  const [closed, setClosed] = useState<string[]>(() => (typeof window === "undefined" ? [] : stored(CLOSED)));
  const idOf = (t: Task) => `${t.item.key}@${t.at}`;
  // From its minute until 30 minutes after; later than that the list already shows it as late.
  const due = tasks.filter((t) => t.reminder && !t.done && !t.moved && now >= Date.parse(t.at) && now - Date.parse(t.at) < 30 * 6e4);
  const ids = due.map(idOf).join("|");
  const label = due.map((t) => t.item.name).join("، ");

  useEffect(() => {
    if (!ids) return;
    const seen = stored(RUNG);
    const fresh = ids.split("|").filter((i) => !seen.includes(i));
    if (!fresh.length) return;
    remember(RUNG, fresh);
    beep();
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification("ميعاد متابعة دلوقتي", { body: label, tag: ids });
    } catch {}
  }, [ids, label]);

  const close = (t: Task) => {
    remember(CLOSED, [idOf(t)]);
    setClosed((c) => [...c, idOf(t)]);
  };
  const shown = due.filter((t) => !closed.includes(idOf(t)));
  if (!shown.length) return null;
  // Drawn on the page itself: inside the inbox's glass panel it would cover the list.
  return createPortal(
    <div dir="rtl" role="alert" className="fixed z-50 top-16 md:top-5 inset-x-4 md:inset-x-auto md:left-6 md:w-[360px] flex flex-col gap-2">
      {shown.map((t) => (
        <div key={idOf(t)} className="rounded-xl border-2 border-[var(--accent)] bg-white shadow-lg p-3.5 flex flex-col gap-2">
          <p className="text-[14px] font-bold text-[var(--navy)]">
            ميعاد {t.item.name} دلوقتي ({hour(t.at)})
          </p>
          <p className="text-[13px] text-gray-700">{t.item.remindNote || t.reason}</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                close(t);
                onOpen(t);
              }}
              className="bg-[var(--navy)] text-white rounded-lg px-3.5 py-2 text-[13px] font-semibold"
            >
              افتحه
            </button>
            <button type="button" onClick={() => close(t)} className="border border-gray-300 rounded-lg px-3.5 py-2 text-[13px] font-semibold">
              شفته
            </button>
          </div>
        </div>
      ))}
    </div>,
    document.body,
  );
}
