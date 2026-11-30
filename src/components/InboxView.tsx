"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import type { LeadOverview, Message } from "@/lib/types";

export function InboxView({ leads }: { leads: LeadOverview[] }) {
  const [selected, setSelected] = useState<LeadOverview | null>(leads[0] ?? null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, startSend] = useTransition();
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    setLoading(true);
    const supabase = createClient();

    (async () => {
      const { data } = await supabase.rpc("crm_lead_messages", { p_uid: selected.uid });
      if (!cancelled) {
        setMessages(data ?? []);
        setLoading(false);
      }
      fetch("/api/inbox/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: selected.uid }),
      });
    })();

    const channel = supabase
      .channel(`messages-${selected.uid}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "wa_bot", table: "messages", filter: `uid=eq.${selected.uid}` },
        (payload) => setMessages((prev) => [...prev, payload.new as Message]),
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [selected]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function send() {
    if (!selected || !draft.trim()) return;
    const text = draft;
    setDraft("");
    startSend(async () => {
      await fetch("/api/inbox/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: selected.uid, text }),
      });
    });
  }

  return (
    <div className="flex h-[calc(100vh-56px)] md:h-screen">
      <div className="w-full md:w-[320px] shrink-0 border-r border-gray-100 overflow-y-auto bg-white">
        <div className="px-4 py-3.5 border-b border-gray-100">
          <h1 className="text-base font-bold text-[var(--navy)]">Sales Inbox</h1>
          <p className="text-[11px] text-gray-500">{leads.length} conversations</p>
        </div>
        {leads.map((lead) => (
          <button
            key={lead.uid}
            onClick={() => setSelected(lead)}
            className={`w-full text-left px-4 py-3 border-b border-gray-50 flex items-center gap-2.5 ${
              selected?.uid === lead.uid ? "bg-[var(--accent-soft)]" : "hover:bg-gray-50"
            }`}
          >
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[var(--navy)] to-[var(--accent)] text-white text-xs font-bold flex items-center justify-center shrink-0">
              {(lead.name || lead.phone || "?")[0]?.toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex justify-between items-baseline gap-1.5">
                <span className="text-[13px] font-semibold truncate">{lead.name || lead.uid}</span>
                {lead.unread_count > 0 && (
                  <span className="text-[10px] bg-[var(--accent)] text-white rounded-full px-1.5 py-0.5 shrink-0">
                    {lead.unread_count}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-gray-400 truncate">{lead.track || lead.phone}</div>
            </div>
          </button>
        ))}
        {leads.length === 0 && <p className="px-4 py-6 text-sm text-gray-400">No conversations yet.</p>}
      </div>

      <div className="hidden md:flex flex-col flex-1 min-w-0">
        {selected ? (
          <>
            <div className="px-5 py-3.5 border-b border-gray-100 bg-white flex items-center justify-between">
              <div>
                <div className="text-sm font-bold">{selected.name || selected.uid}</div>
                <div className="text-[11px] text-gray-500">{selected.phone}</div>
              </div>
              <a href={`/leads/${selected.uid}`} className="text-[12px] text-[var(--accent)] font-semibold">
                View full profile →
              </a>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-3 bg-[var(--background)]">
              {loading && <p className="text-xs text-gray-400">Loading…</p>}
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`max-w-[65%] rounded-2xl px-3.5 py-2.5 text-[13px] ${
                    m.role === "user"
                      ? "bg-white self-start rounded-bl-sm"
                      : m.role === "sales"
                        ? "bg-[var(--accent)] text-white self-end rounded-br-sm"
                        : "bg-[#eef1ff] self-end rounded-br-sm"
                  }`}
                >
                  {m.role !== "user" && (
                    <div className="text-[10px] opacity-70 mb-0.5">{m.role === "sales" ? "You" : "SeO (auto)"}</div>
                  )}
                  {m.text}
                </div>
              ))}
              <div ref={bottomRef} />
            </div>

            <div className="px-4 py-3 border-t border-gray-100 bg-white flex gap-2">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && send()}
                placeholder="Type a reply…"
                className="flex-1 px-3.5 py-2.5 border border-gray-200 rounded-full text-sm outline-none"
              />
              <button
                onClick={send}
                disabled={sending || !draft.trim()}
                className="bg-[var(--navy)] text-white text-sm font-semibold rounded-full px-5 disabled:opacity-60"
              >
                Send
              </button>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-gray-400 text-sm">
            Select a conversation
          </div>
        )}
      </div>
    </div>
  );
}
