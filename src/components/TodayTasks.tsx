"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { buildTasks, isLate, type Group } from "@/lib/today";
import { ReminderBell } from "@/components/ReminderBell";
import { Due, hour, LABEL, TONE, useNow } from "@/components/todayUi";

// Today's tasks pinned at the top of the inbox list, above the older chats.
export function TodayTasks({ group, openUid, onOpen }: { group: Group; openUid: string | null; onOpen: (uid: string) => void }) {
  const router = useRouter();
  const now = useNow();
  const [folded, setFolded] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 60_000);
    return () => clearInterval(timer);
  }, [router]);

  const tasks = useMemo(() => (now ? buildTasks(group.plan ?? [], group.items, new Date(now)) : []), [group, now]);
  const open = tasks.filter((t) => !t.done && !t.moved);
  const current = tasks.find((t) => openUid && t.item.uids.includes(openUid));

  return (
    <div dir="rtl" className="shrink-0 border-b-4 border-black/10 bg-white flex flex-col max-h-[46%] min-h-0">
      <ReminderBell tasks={open} now={now} onOpen={(t) => onOpen(t.item.uid)} />
      <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-2">
        <button type="button" aria-expanded={!folded} onClick={() => setFolded((f) => !f)} className="text-[15px] font-bold text-[var(--navy)]">
          تاسكات النهارده <span className="tabular-nums font-semibold text-gray-600">(فاضل {open.length})</span> <span aria-hidden="true">{folded ? "▾" : "▴"}</span>
        </button>
        <Link
          href={`/today?agent=${group.id}${current && !current.done && openUid ? `&uid=${encodeURIComponent(openUid)}` : ""}`}
          className="rounded-lg bg-[var(--navy)] text-white px-3 py-1.5 text-[12.5px] font-semibold"
        >
          {current && !current.done ? "سجّل نتيجة المكالمة" : "ارجع للخطة"}
        </Link>
      </div>
      {!folded && (
        <ul className="overflow-y-auto min-h-0 px-2 pb-2 flex flex-col gap-1">
          {open.map((t) => {
            const active = t === current;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => onOpen(t.item.uid)}
                  className={`w-full text-right flex items-center gap-2.5 rounded-lg border-s-[5px] px-2.5 py-1.5 ${TONE[t.kind].border} ${active ? "bg-[var(--accent-soft)]" : now && isLate(t, now) ? "bg-red-50" : "hover:bg-black/[0.035]"}`}
                >
                  <span className="w-[58px] shrink-0 text-[13px] font-bold tabular-nums">{hour(t.at)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold text-[#111B21]">{t.item.name}</span>
                    <Due task={t} now={now} />
                  </span>
                  <span className={`shrink-0 text-[11px] font-semibold rounded-full px-2 py-0.5 ${TONE[t.kind].solid}`}>{LABEL[t.kind]}</span>
                </button>
              </li>
            );
          })}
          {now > 0 && open.length === 0 && <li className="px-2 py-3 text-[13px] text-gray-600">خلصت تاسكات النهارده.</li>}
        </ul>
      )}
    </div>
  );
}
