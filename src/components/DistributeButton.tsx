"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export function DistributeButton({ unassigned, agents }: { unassigned: number; agents: number }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  function run() {
    if (!confirm(`توزيع ${unassigned} عميل بالتساوي على ${agents} من فريق السيلز؟`)) return;
    start(async () => {
      const res = await fetch("/api/leads/distribute", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      setMsg(res.ok ? `اتوزّع ${body.assigned} عميل ✓` : body.error ?? "Failed");
      router.refresh();
    });
  }

  return (
    <div className="flex items-center gap-3 flex-wrap">
      <button
        onClick={run}
        disabled={busy || unassigned === 0 || agents === 0}
        className="bg-[var(--navy)] text-white text-sm font-semibold rounded-xl px-4 py-2.5 disabled:opacity-50"
      >
        {busy ? "Distributing…" : "Distribute evenly"}
      </button>
      {msg && <span className="text-sm text-gray-600">{msg}</span>}
    </div>
  );
}
