"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { STAGES, type LeadStage } from "@/lib/types";

export function StageSelector({ uid, currentStage }: { uid: string; currentStage: LeadStage }) {
  const [stage, setStage] = useState(currentStage);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function setStageAndSave(next: LeadStage) {
    setStage(next);
    startTransition(async () => {
      await fetch(`/api/leads/${uid}/stage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: next }),
      });
      router.refresh();
    });
  }

  return (
    <div className="flex gap-2 flex-wrap">
      {STAGES.map((s) => {
        const active = s.value === stage;
        return (
          <button
            key={s.value}
            disabled={pending}
            onClick={() => setStageAndSave(s.value)}
            className={`text-[12px] font-semibold px-3.5 py-1.5 rounded-full border transition-colors disabled:opacity-60 ${
              active
                ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                : "border-gray-200 text-gray-700 hover:border-[var(--accent)]"
            }`}
          >
            {s.label}
            {active ? " ✓" : ""}
          </button>
        );
      })}
    </div>
  );
}
