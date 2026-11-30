"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type Suggestion = { title: string; detail: string };

export function InsightsActions() {
  const [analyzing, startAnalyze] = useTransition();
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<string | null>(null);
  const router = useRouter();

  function runAnalysis() {
    setError(null);
    startAnalyze(async () => {
      const res = await fetch("/api/insights/analyze", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? "Analysis failed.");
        return;
      }
      setLastRun(`Analyzed ${body.analyzed} conversation${body.analyzed === 1 ? "" : "s"} just now.`);
      if (body.errors?.length) setError(`${body.errors.length} failed: ${body.errors[0]}`);
      router.refresh();
    });
  }

  async function getSuggestions() {
    setError(null);
    setLoadingSuggestions(true);
    try {
      const res = await fetch("/api/insights/suggestions", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? "Could not generate suggestions.");
        return;
      }
      setSuggestions(body.suggestions ?? []);
    } finally {
      setLoadingSuggestions(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2.5 items-center">
        <button
          onClick={runAnalysis}
          disabled={analyzing}
          className="bg-[var(--navy)] text-white text-[12.5px] font-semibold rounded-lg px-4 py-2.5 disabled:opacity-60"
        >
          {analyzing ? "Reading conversations…" : "Analyze new conversations"}
        </button>
        <button
          onClick={getSuggestions}
          disabled={loadingSuggestions}
          className="bg-white border border-gray-200 text-[12.5px] font-semibold rounded-lg px-4 py-2.5 disabled:opacity-60"
        >
          {loadingSuggestions ? "Thinking…" : "Generate improvement suggestions"}
        </button>
        {lastRun && <span className="text-[11.5px] text-gray-500">{lastRun}</span>}
      </div>

      {error && <p className="text-[12.5px] text-[var(--danger)]">{error}</p>}

      {suggestions && suggestions.length > 0 && (
        <div className="bg-white rounded-2xl p-5">
          <div className="text-sm font-bold mb-3">Suggestions to improve the bot &amp; sales process</div>
          <div className="flex flex-col gap-3">
            {suggestions.map((s, i) => (
              <div key={i} className="flex gap-3">
                <div className="w-6 h-6 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-bold flex items-center justify-center shrink-0">
                  {i + 1}
                </div>
                <div>
                  <div className="text-[13px] font-semibold">{s.title}</div>
                  <div className="text-[12.5px] text-gray-600 mt-0.5">{s.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
