"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { announceMove } from "@/lib/leadMoves";

// The message salespeople get, on every page, when a new customer has waited too long:
// the first one to press "خده ليا" owns the customer and the message goes away for the rest.

type Late = { uid: string; name: string | null; track: string | null; minutes: number; mine: boolean; owner_name: string | null };

const SHOWN = 3;
const waited = (m: number) => (m < 60 ? `${m} دقيقة` : `${Math.floor(m / 60)} س${m % 60 ? ` و${m % 60} د` : ""}`);

export function LateLeads({ userId }: { userId: string }) {
  const [late, setLate] = useState<Late[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(new Set()); // minimised; a new late customer opens it again
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    const { data, error: failed } = await createClient().rpc("crm_late_leads");
    if (!failed) setLate((data ?? []) as Late[]);
  }, []);

  useEffect(() => {
    const supabase = createClient();
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 10_000);
    document.addEventListener("visibilitychange", load);
    const channel = supabase
      .channel("crm-leads", { config: { private: true } })
      .on("broadcast", { event: "moved" }, ({ payload }) => {
        const { uid, to } = payload as { uid: string; to: string | null };
        // Back to "nobody": still visible to everyone, so only lists need a refresh.
        if (to && to !== userId) setLate((l) => l.filter((x) => x.uid !== uid));
        announceMove({ uid, mine: !to || to === userId });
        void load();
      })
      .subscribe();
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
      supabase.removeChannel(channel);
    };
  }, [load, userId]);

  async function take(uid: string) {
    setBusy(uid);
    setError(null);
    try {
      const res = await fetch(`/api/leads/${encodeURIComponent(uid)}/take`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        // A full load: the inbox picks its open chat only when it starts.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign(`/inbox?uid=${encodeURIComponent(uid)}`);
        return;
      }
      setError(body.error || "ما اتاخدش. جرّب تاني.");
      if (body.taken) setLate((l) => l.filter((x) => x.uid !== uid));
    } catch {
      setError("مفيش اتصال بالإنترنت. العميل ما اتاخدش.");
    }
    setBusy(null);
  }

  if (!late.length && !error) return null;
  const open = !!error || late.some((l) => !hidden.has(l.uid));

  if (!open) {
    return (
      <button
        dir="rtl"
        onClick={() => setHidden(new Set())}
        className="fixed z-40 top-16 md:top-4 left-4 md:left-[108px] rounded-full bg-red-600 text-white px-4 py-2 text-[13px] font-bold shadow-lg"
      >
        {late.length} عميل جديد مستني رد
      </button>
    );
  }
  return (
    <section
      dir="rtl"
      aria-label="عملاء جداد اتأخرنا عليهم"
      className="fixed z-40 top-16 md:top-4 inset-x-3 md:inset-x-auto md:left-[108px] md:w-[380px] rounded-2xl bg-white border-2 border-red-600 shadow-[0_10px_40px_rgba(11,20,51,.3)] overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 bg-red-600 text-white px-4 py-2">
        <h2 role="status" className="text-[14px] font-bold">
          {late.length ? `${late.length} عميل جديد مستني رد، كلموه دلوقتي` : "عملاء جداد"}
        </h2>
        <button
          onClick={() => {
            setError(null);
            setHidden(new Set(late.map((l) => l.uid)));
          }}
          className="text-[13px] font-semibold underline underline-offset-2 py-1"
        >
          صغّر
        </button>
      </div>
      <ul className="divide-y divide-gray-100 max-h-[45vh] overflow-y-auto">
        {late.slice(0, SHOWN).map((l) => (
          <li key={l.uid} className="flex items-center gap-3 px-4 py-2.5">
            <div className="flex-1 min-w-0">
              <div className="text-[14px] font-semibold text-[var(--navy)] truncate">{l.name || "عميل بدون اسم"}</div>
              <div className="text-[12.5px] text-gray-700">
                {l.mine
                  ? `معاك ومستني من ${waited(l.minutes)}. ظهر لباقي السيلز كمان.`
                  : l.owner_name
                    ? `مع ${l.owner_name} ومستني من ${waited(l.minutes)}`
                    : `مش مع حد، ومستني من ${waited(l.minutes)}`}
                {l.track && ` · ${l.track}`}
              </div>
            </div>
            <button
              disabled={busy !== null}
              onClick={() => void take(l.uid)}
              className="shrink-0 rounded-xl bg-[var(--accent)] text-[var(--navy)] px-4 py-2.5 text-[13.5px] font-bold disabled:opacity-50"
            >
              {busy === l.uid ? "..." : "خده ليا"}
            </button>
          </li>
        ))}
      </ul>
      {late.length > SHOWN && <p className="px-4 py-2 text-[12.5px] text-gray-700 border-t border-gray-100">و{late.length - SHOWN} كمان بعد دول.</p>}
      {error && (
        <p role="alert" className="px-4 py-2.5 text-[13px] font-semibold text-[var(--danger)] border-t border-gray-100">
          {error}
        </p>
      )}
    </section>
  );
}
