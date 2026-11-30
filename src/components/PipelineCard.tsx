"use client";

import Link from "next/link";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { STAGES, type LeadOverview } from "@/lib/types";

export function PipelineCard({ lead }: { lead: LeadOverview }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function move(stage: string) {
    startTransition(async () => {
      await fetch(`/api/leads/${lead.uid}/stage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage }),
      });
      router.refresh();
    });
  }

  return (
    <div className="border border-gray-100 rounded-xl p-2.5 flex flex-col gap-1.5 bg-[var(--background)]/40">
      <Link href={`/leads/${lead.uid}`} className="text-[12.5px] font-semibold">
        {lead.name || lead.uid}
      </Link>
      <div className="text-[11px] text-gray-500">{lead.track || lead.source || "—"}</div>
      <div className="text-[10.5px] text-gray-400">
        {lead.unread_count > 0 ? `${lead.unread_count} unread · ` : ""}
        {lead.assigned_agent_name || "Unassigned"}
      </div>
      <select
        disabled={pending}
        value={lead.stage}
        onChange={(e) => move(e.target.value)}
        className="mt-1 text-[11px] border border-gray-200 rounded-md px-1.5 py-1 bg-white disabled:opacity-60"
      >
        {STAGES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
    </div>
  );
}
