"use client";

import { useState } from "react";

export function CopyLink({ url, label }: { url: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-40 shrink-0 text-gray-600">{label}</span>
      <code dir="ltr" className="flex-1 min-w-0 truncate bg-gray-50 border border-gray-100 rounded-lg px-2.5 py-1.5 text-xs">
        {url}
      </code>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard?.writeText(url).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          });
        }}
        className="shrink-0 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--accent-soft-border)]"
      >
        {done ? "Copied ✓" : "Copy"}
      </button>
    </div>
  );
}
