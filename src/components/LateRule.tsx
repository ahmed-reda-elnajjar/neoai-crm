"use client";

import { useState, useTransition } from "react";

// When a new customer counts as late, and which hours are counted.
export function LateRule({ rule }: { rule: { minutes: number; from: number; to: number } }) {
  const [v, setV] = useState({ minutes: String(rule.minutes), from: String(rule.from), to: String(rule.to) });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();

  function save() {
    setMsg(null);
    start(async () => {
      const res = await fetch("/api/team/late-rule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ minutes: Number(v.minutes), from: Number(v.from), to: Number(v.to) }),
      });
      const body = await res.json().catch(() => ({}));
      setMsg(res.ok ? "Saved ✓" : (body.error ?? "Failed"));
    });
  }

  const field = (key: keyof typeof v, label: string, min: number, max: number) => (
    <label className="flex flex-col gap-1 text-[13px] text-gray-600">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        value={v[key]}
        onChange={(e) => setV({ ...v, [key]: e.target.value })}
        className="w-28 h-9 px-3 border border-gray-200 rounded-lg text-sm text-[#111B21] outline-none"
      />
    </label>
  );

  return (
    <div className="bg-white rounded-2xl p-4 md:p-5 flex flex-col gap-3">
      <div>
        <div className="font-semibold text-[#111B21]">Late reply to a new customer</div>
        <div className="text-sm text-gray-500 mt-0.5">
          If nobody contacts a new customer in this time, every sales agent gets a message and the first to press «خده ليا» keeps the customer. Only working hours count (Cairo time, Friday off). 0 minutes turns it off.
        </div>
      </div>
      <div className="flex items-end gap-3 flex-wrap">
        {field("minutes", "Minutes", 0, 600)}
        {field("from", "Work starts (0–23)", 0, 23)}
        {field("to", "Work ends (1–24)", 1, 24)}
        <button onClick={save} disabled={busy} className="bg-[var(--navy)] text-white text-sm font-semibold rounded-xl px-4 py-2.5 disabled:opacity-60">
          {busy ? "Saving…" : "Save"}
        </button>
        {msg && (
          <span role="status" className="text-sm text-gray-600">
            {msg}
          </span>
        )}
      </div>
    </div>
  );
}
