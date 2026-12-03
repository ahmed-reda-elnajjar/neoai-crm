"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type Member = { user_id: string; name: string };

export function RemoveMemberButton({
  userId,
  name,
  customers,
  others,
}: {
  userId: string;
  name: string;
  customers: number;
  others: Member[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("");
  const [busy, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  function remove() {
    setErr(null);
    start(async () => {
      const res = await fetch("/api/team/member", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, reassignTo: to || null }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(body.error ?? "Failed");
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="text-[12px] text-red-600 font-semibold hover:underline">
        Remove
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-[12px] text-red-900 min-w-[240px]">
      <div className="font-semibold">
        Remove {name}? Their login stops working right away. This can’t be undone.
      </div>
      {customers > 0 && (
        <label className="flex flex-col gap-1">
          <span>Give their {customers} customers to</span>
          <select
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="h-8 px-2 rounded-lg bg-white border border-red-200 text-[#111B21] font-semibold"
          >
            <option value="">— Unassigned —</option>
            {others.map((o) => (
              <option key={o.user_id} value={o.user_id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {err && <div className="text-red-700">{err}</div>}
      <div className="flex gap-2">
        <button
          onClick={remove}
          disabled={busy}
          className="h-8 px-3 rounded-lg bg-red-600 text-white font-semibold disabled:opacity-60"
        >
          {busy ? "Removing…" : "Remove"}
        </button>
        <button onClick={() => setOpen(false)} disabled={busy} className="h-8 px-3 rounded-lg text-red-800">
          Cancel
        </button>
      </div>
    </div>
  );
}
