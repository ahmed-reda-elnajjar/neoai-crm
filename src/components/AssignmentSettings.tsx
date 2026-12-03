"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type Mode = "manual" | "by_course" | "first_reply";
type Member = { user_id: string; name: string; role: string };
type Route = { course: string; agent: string };

const ANY = "*";

const MODES: { value: Mode; title: string; hint: string }[] = [
  { value: "manual", title: "Manual", hint: "You hand out every new customer yourself." },
  { value: "by_course", title: "By course", hint: "Each course goes straight to the agent you pick for it." },
  {
    value: "first_reply",
    title: "First to reply",
    hint: "New customers show for all agents. Whoever replies or calls first keeps the customer, and it disappears for everyone else.",
  },
];

export function AssignmentSettings({
  mode: initialMode,
  routes: initialRoutes,
  courses,
  team,
}: {
  mode: Mode;
  routes: Route[];
  courses: string[];
  team: Member[];
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [routes, setRoutes] = useState<Record<string, string>>(
    Object.fromEntries(initialRoutes.map((r) => [r.course, r.agent])),
  );
  const [extra, setExtra] = useState("");
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  const known = Array.from(new Set([...courses, ...initialRoutes.map((r) => r.course), ...Object.keys(routes)]))
    .filter((c) => c !== ANY)
    .sort((a, b) => a.localeCompare(b));
  const sales = team.filter((t) => t.role !== "owner");

  function save() {
    setMsg(null);
    start(async () => {
      const res = await fetch("/api/team/assignment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          routes: Object.entries(routes)
            .filter(([, agent]) => agent)
            .map(([course, agent]) => ({ course, agent })),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(body.error ?? "Failed");
        return;
      }
      setMsg(
        mode === "by_course"
          ? `Saved ✓ · ${body.stillUnassigned} customers have a course with no agent picked`
          : "Saved ✓",
      );
      router.refresh();
    });
  }

  const picker = (course: string) => (
    <select
      value={routes[course] ?? ""}
      onChange={(e) => setRoutes((prev) => ({ ...prev, [course]: e.target.value }))}
      aria-label={`Agent for ${course === ANY ? "any other course" : course}`}
      className={`h-9 px-2.5 rounded-lg text-sm font-semibold outline-none ${
        routes[course] ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "bg-gray-100 text-gray-500"
      }`}
    >
      <option value="">— nobody (stays unassigned) —</option>
      {sales.map((t) => (
        <option key={t.user_id} value={t.user_id}>
          {t.name}
        </option>
      ))}
    </select>
  );

  return (
    <div className="bg-white rounded-2xl p-4 md:p-5 flex flex-col gap-4">
      <div>
        <div className="font-semibold text-[#111B21]">New customers from the campaigns</div>
        <div className="text-sm text-gray-500 mt-0.5">Choose how new customers reach the sales team.</div>
      </div>

      <div role="radiogroup" aria-label="Assignment mode" className="grid gap-2.5 md:grid-cols-3">
        {MODES.map((m) => {
          const on = mode === m.value;
          return (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setMode(m.value)}
              className={`text-left rounded-xl border p-3.5 transition-colors ${
                on ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-gray-200 hover:border-gray-300"
              }`}
            >
              <div className="flex items-center gap-2 font-semibold text-[#111B21]">
                <span
                  className={`w-4 h-4 rounded-full border-2 ${on ? "border-[var(--accent)] bg-[var(--accent)] shadow-[inset_0_0_0_2px_white]" : "border-gray-300"}`}
                />
                {m.title}
              </div>
              <div className="text-[13px] text-gray-500 mt-1">{m.hint}</div>
            </button>
          );
        })}
      </div>

      {mode === "by_course" && (
        <div className="flex flex-col gap-2">
          {sales.length === 0 && <p className="text-sm text-amber-700">Add a sales agent first.</p>}
          <div className="rounded-xl border border-gray-100 divide-y divide-gray-100">
            {known.map((c) => (
              <div key={c} className="flex items-center justify-between gap-3 px-3.5 py-2.5 flex-wrap">
                <span className="text-sm font-medium text-[#111B21]" dir="auto">{c}</span>
                {picker(c)}
              </div>
            ))}
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 flex-wrap bg-gray-50">
              <span className="text-sm font-medium text-gray-600">Any other course / not known yet</span>
              {picker(ANY)}
            </div>
          </div>
          <div className="flex gap-2 items-center">
            <input
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              placeholder="Add a course name exactly as on the website"
              className="flex-1 min-w-0 h-9 px-3 border border-gray-200 rounded-lg text-sm outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const c = extra.trim();
                if (c) setRoutes((prev) => ({ ...prev, [c]: prev[c] ?? "" }));
                setExtra("");
              }}
              className="h-9 px-3 rounded-lg border border-gray-200 text-sm font-semibold"
            >
              Add
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-3 flex-wrap">
        <button
          onClick={save}
          disabled={busy}
          className="bg-[var(--navy)] text-white text-sm font-semibold rounded-xl px-4 py-2.5 disabled:opacity-60"
        >
          {busy ? "Saving…" : "Save"}
        </button>
        {msg && <span className="text-sm text-gray-600">{msg}</span>}
      </div>
    </div>
  );
}
