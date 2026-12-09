"use client";

import Link from "next/link";
import { formatPhone, leadPhone } from "@/lib/phone";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { LeadOverview } from "@/lib/types";

type Member = { user_id: string; name: string; role: string };

const STAGE_STYLE: Record<string, string> = {
  new: "bg-gray-100 text-gray-700",
  contacted: "bg-blue-100 text-blue-700",
  interested: "bg-green-100 text-green-700",
  negotiating: "bg-orange-100 text-orange-800",
  confirmed: "bg-gray-200 text-gray-700",
  lost: "bg-red-100 text-red-700",
};
export const STAGE_LABEL: Record<string, string> = {
  new: "New",
  contacted: "Contacted",
  interested: "Interested",
  negotiating: "Negotiating",
  confirmed: "Confirmed ✓",
  lost: "Lost",
};

export function LeadsTable({
  leads,
  team,
  canDelete = false,
  canAssignOwner = false,
}: {
  leads: LeadOverview[];
  team: Member[];
  canDelete?: boolean;
  canAssignOwner?: boolean;
}) {
  // A sales manager can't hand customers to the owner; the owner still shows on chats already theirs.
  const assignable = (current?: string | null) =>
    team.filter((t) => canAssignOwner || t.role !== "owner" || t.user_id === current);
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState("");
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const allPicked = leads.length > 0 && picked.size === leads.length;
  const nameOf = useMemo(() => new Map(team.map((t) => [t.user_id, t.name])), [team]);

  function toggle(uid: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  }

  function assign(uids: string[], agentId: string) {
    setMsg(null);
    start(async () => {
      const res = await fetch("/api/leads/bulk-assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uids, agentId: agentId || null }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(body.error ?? "Failed");
        return;
      }
      setMsg(`${body.updated} customer${body.updated === 1 ? "" : "s"} → ${agentId ? nameOf.get(agentId) : "Unassigned"} ✓`);
      setPicked(new Set());
      router.refresh();
    });
  }

  function removePicked() {
    const uids = [...picked];
    const names = leads
      .filter((l) => picked.has(l.uid))
      .slice(0, 5)
      .map((l) => l.name || l.uid)
      .join("، ");
    const more = uids.length > 5 ? ` +${uids.length - 5}` : "";
    const ok = window.confirm(
      `هيتمسح ${uids.length} عميل نهائياً مع كل رسايلهم وتحليلهم:\n${names}${more}\n\nالمسح ده مش بيرجع. متأكد؟`,
    );
    if (!ok) return;
    setMsg(null);
    start(async () => {
      const res = await fetch("/api/leads/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uids }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(body.error ?? "Failed");
        return;
      }
      setMsg(`اتمسح ${body.deleted} عميل ✓`);
      setPicked(new Set());
      router.refresh();
    });
  }

  return (
    <>
      {picked.size > 0 && (
        <div className="sticky top-16 md:top-3 z-10 bg-[var(--navy)] text-white rounded-2xl px-4 py-3 flex items-center gap-3 flex-wrap shadow-lg">
          <span className="font-semibold text-sm">{picked.size} selected</span>
          <span className="text-sm text-white/80">Assign to</span>
          <select
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="h-9 px-2.5 rounded-lg bg-white text-[#111B21] text-sm font-semibold"
          >
            <option value="">— Unassigned —</option>
            {assignable(null).map((t) => (
              <option key={t.user_id} value={t.user_id}>
                {t.name}
              </option>
            ))}
          </select>
          <button
            onClick={() => assign([...picked], target)}
            disabled={busy}
            className="h-9 px-4 rounded-lg bg-[var(--accent)] text-white text-sm font-semibold disabled:opacity-60"
          >
            {busy ? "Saving…" : "Apply"}
          </button>
          <button onClick={() => setPicked(new Set())} className="text-sm text-white/70 hover:text-white">
            Clear
          </button>
          {canDelete && (
            <button
              onClick={removePicked}
              disabled={busy}
              className="ms-auto h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-60"
            >
              {busy ? "…" : `Delete ${picked.size}`}
            </button>
          )}
        </div>
      )}
      {msg && <p className="text-sm text-gray-600">{msg}</p>}

      <div className="bg-white rounded-2xl overflow-hidden overflow-x-auto">
        <table className="w-full text-sm border-collapse min-w-[820px]">
          <thead>
            <tr className="bg-gray-50 text-left text-gray-500">
              <th className="ps-4 py-3 w-8">
                <input
                  type="checkbox"
                  aria-label="Select all"
                  checked={allPicked}
                  onChange={() => setPicked(allPicked ? new Set() : new Set(leads.map((l) => l.uid)))}
                />
              </th>
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Phone</th>
              <th className="px-4 py-3 font-semibold">Source / Course</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Last activity</th>
              <th className="px-4 py-3 font-semibold">Agent</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {leads.map((lead) => (
              <tr key={lead.uid} className={`border-t border-gray-100 ${picked.has(lead.uid) ? "bg-[var(--accent-soft)]" : ""}`}>
                <td className="ps-4 py-3">
                  <input
                    type="checkbox"
                    aria-label={`Select ${lead.name || lead.uid}`}
                    checked={picked.has(lead.uid)}
                    onChange={() => toggle(lead.uid)}
                  />
                </td>
                <td className="px-4 py-3 font-semibold">{lead.name || lead.uid}</td>
                <td className="px-4 py-3" dir="ltr">{leadPhone(lead).phone ? formatPhone(leadPhone(lead).phone!) : <span className="text-xs text-gray-400" dir="rtl">رقم مخفي – username</span>}</td>
                <td className="px-4 py-3 text-gray-600">
                  {lead.source || "—"}
                  {lead.track ? ` · ${lead.track}` : ""}
                </td>
                <td className="px-4 py-3">
                  <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${STAGE_STYLE[lead.stage]}`}>
                    {STAGE_LABEL[lead.stage]}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-500">
                  {lead.last_message_at ? new Date(lead.last_message_at).toLocaleString() : "—"}
                </td>
                <td className="px-4 py-3">
                  <select
                    value={lead.assigned_agent ?? ""}
                    onChange={(e) => assign([lead.uid], e.target.value)}
                    disabled={busy}
                    aria-label={`Agent for ${lead.name || lead.uid}`}
                    className={`h-8 px-2 rounded-lg text-[13px] font-semibold outline-none ${
                      lead.assigned_agent ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "bg-gray-100 text-gray-500"
                    }`}
                  >
                    <option value="">Unassigned</option>
                    {assignable(lead.assigned_agent).map((t) => (
                      <option key={t.user_id} value={t.user_id} disabled={!canAssignOwner && t.role === "owner"}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  {lead.transferred_from_name && (
                    <div className="mt-1 text-[11.5px] text-[#5B3FA8] font-semibold" title={lead.transferred_by_name ? `by ${lead.transferred_by_name}` : undefined}>
                      ↪ from {lead.transferred_from_name}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <Link href={`/leads/${lead.uid}`} className="text-[var(--accent)] font-semibold">
                    Open profile
                  </Link>
                </td>
              </tr>
            ))}
            {leads.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                  No leads match this filter yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
