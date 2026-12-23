"use client";

import { useState } from "react";

type Kind = "material" | "feedback";
const LABEL: Record<Kind, string> = { material: "الماتيريال", feedback: "الفيدباك" };
const ICON: Record<Kind, string> = { material: "📎", feedback: "⭐" };

// The two link fields on a session card. Managers fill them in; everyone else opens or copies.
export function SessionLinks(props: { courseId: string; n: number; material: string; feedback: string; canEdit: boolean }) {
  if (!props.canEdit && !props.material && !props.feedback) return null;
  return (
    <div className="mt-1.5 pt-2 border-t border-gray-100 flex flex-col gap-1.5">
      <LinkField {...props} kind="material" initial={props.material} />
      <LinkField {...props} kind="feedback" initial={props.feedback} />
    </div>
  );
}

function LinkField({ courseId, n, kind, initial, canEdit }: { courseId: string; n: number; kind: Kind; initial: string; canEdit: boolean }) {
  const [url, setUrl] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (draft.trim() === url) return setEditing(false);
    setBusy(true);
    setError("");
    const res = await fetch("/api/sessions/link", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ courseId, n, kind, url: draft }),
    }).catch(() => null);
    const body = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(body?.error ?? "اللينك ما اتحفظش، جرّب تاني");
    setUrl(body.url);
    setDraft(body.url);
    setEditing(false);
  }

  if (!url && !canEdit) return null;

  if (canEdit && (editing || !url)) {
    return (
      <form onSubmit={save} className="flex flex-col gap-1">
        <label className="text-[12px] font-bold text-gray-700">
          {ICON[kind]} لينك {LABEL[kind]}
          <span className="mt-1 flex gap-1.5">
            <input
              dir="ltr"
              inputMode="url"
              autoFocus={editing}
              value={draft}
              disabled={busy}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="https://"
              className="flex-1 min-w-0 h-9 rounded-lg border border-gray-300 bg-white px-2.5 text-[12.5px] font-normal text-[var(--foreground)] placeholder:text-gray-500 focus:outline-none focus:border-[var(--accent)]"
            />
            {(editing || draft.trim()) && (
              <button type="submit" disabled={busy} className="h-9 shrink-0 rounded-lg bg-[var(--navy)] px-3 text-[12.5px] font-bold text-white disabled:opacity-60">
                {busy ? "..." : "حفظ"}
              </button>
            )}
          </span>
        </label>
        {error && <span role="alert" className="text-[12px] text-red-700">{error}</span>}
      </form>
    );
  }

  const small = "h-9 shrink-0 rounded-lg border border-gray-200 px-2 text-[12px] font-semibold text-gray-700 hover:border-[var(--accent)]";
  return (
    <div className="flex gap-1.5">
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        title={url}
        className="flex-1 min-w-0 h-9 rounded-lg border border-[var(--accent-soft-border)] bg-[var(--accent-soft)] px-2.5 flex items-center gap-1 text-[12.5px] font-bold text-[var(--accent-text)]"
      >
        {ICON[kind]} <span className="truncate">{LABEL[kind]}</span>
      </a>
      <button
        type="button"
        className={small}
        onClick={() =>
          navigator.clipboard?.writeText(url).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          })
        }
      >
        {copied ? "تم ✓" : "نسخ"}
      </button>
      {canEdit && (
        <button type="button" className={small} onClick={() => setEditing(true)}>
          تعديل
        </button>
      )}
    </div>
  );
}
