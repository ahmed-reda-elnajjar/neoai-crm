"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { useSignOut } from "@/lib/useSignOut";
import type { LeadOverview, Message } from "@/lib/types";

const CALL_NOTE_PREFIX = "__call__";

function StatusTicks({ status }: { status: Message["status"] }) {
  if (status === "failed") {
    return (
      <span className="text-[11px] text-red-200" title="Failed to send">
        ⚠
      </span>
    );
  }
  if (status === "read") {
    return (
      <span className="text-[12px] text-sky-300 leading-none tracking-[-2px]" title="Read">
        ✓✓
      </span>
    );
  }
  if (status === "delivered") {
    return (
      <span className="text-[12px] opacity-75 leading-none tracking-[-2px]" title="Delivered">
        ✓✓
      </span>
    );
  }
  return (
    <span className="text-[12px] opacity-75 leading-none" title="Sent">
      ✓
    </span>
  );
}

function VoiceNote({ mediaId }: { mediaId: string }) {
  return (
    <audio controls preload="none" className="h-9 max-w-[230px] -mx-1">
      <source src={`/api/media/${mediaId}`} />
    </audio>
  );
}

function timeAgo(iso: string | null) {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.round(ms / 60000);
  if (mins < 1) return "الآن";
  if (mins < 60) return `منذ ${mins} د`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `منذ ${hours} س`;
  return `منذ ${Math.round(hours / 24)} يوم`;
}

export function InboxView({
  leads: initialLeads,
  isOwner,
  agentName,
}: {
  leads: LeadOverview[];
  isOwner: boolean;
  agentName: string;
}) {
  const signOut = useSignOut();
  const [leads, setLeads] = useState<LeadOverview[]>(initialLeads);
  const [selected, setSelected] = useState<LeadOverview | null>(initialLeads[0] ?? null);
  // Phones show one pane at a time: the list, or the open chat (full screen).
  const [mobileChat, setMobileChat] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, startSend] = useTransition();
  const [calling, startCall] = useTransition();
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<LeadOverview | null>(selected);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  // Per-conversation stream: loads history for the open thread and appends
  // new messages to it as they arrive.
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
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "wa_bot", table: "messages", filter: `uid=eq.${selected.uid}` },
        (payload) => {
          const updated = payload.new as Message;
          setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [selected]);

  // Inbox-wide stream: keeps the sidebar (ordering + unread badges) live
  // without a manual refresh, no matter which conversation is open.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("inbox-overview")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "wa_bot", table: "messages" },
        (payload) => {
          const msg = payload.new as Message;
          const isOpen = selectedRef.current?.uid === msg.uid;
          setLeads((prev) => {
            const idx = prev.findIndex((l) => l.uid === msg.uid);
            if (idx === -1) return prev;
            const lead = prev[idx];
            const updated: LeadOverview = {
              ...lead,
              last_message_at: msg.created_at,
              message_count: lead.message_count + 1,
              unread_count: msg.role === "user" && !isOpen ? lead.unread_count + 1 : lead.unread_count,
            };
            return [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
          });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Phone back button / back gesture closes the chat and returns to the list.
  useEffect(() => {
    const onPop = () => setMobileChat(false);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function closeMobileChat() {
    if (window.history.state?.crmChat) window.history.back();
    else setMobileChat(false);
  }

  function selectLead(lead: LeadOverview) {
    setSelected(lead);
    if (window.matchMedia("(max-width: 767px)").matches && !mobileChat) {
      window.history.pushState({ ...(window.history.state || {}), crmChat: true }, "");
      setMobileChat(true);
    }
    // Clear the unread badge immediately — /api/inbox/read persists it server-side.
    setLeads((prev) => prev.map((l) => (l.uid === lead.uid ? { ...l, unread_count: 0 } : l)));
  }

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

  function logCall() {
    if (!selected) return;
    const uid = selected.uid;
    startCall(async () => {
      const res = await fetch("/api/inbox/call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid }),
      });
      if (res.ok) {
        const now = new Date().toISOString();
        setLeads((prev) => prev.map((l) => (l.uid === uid ? { ...l, last_call_at: now } : l)));
        setSelected((prev) => (prev && prev.uid === uid ? { ...prev, last_call_at: now } : prev));
      }
    });
  }

  function undoCall() {
    if (!selected) return;
    const uid = selected.uid;
    if (!confirm("إلغاء آخر اتصال متسجّل للعميل ده؟")) return;
    startCall(async () => {
      const res = await fetch("/api/inbox/call", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid }),
      });
      if (!res.ok) return;
      // Drop the most recent call note from the open thread and roll the
      // "last call" stamp back to the previous call note (if any).
      const callNotes = messages.filter((m) => m.text?.startsWith(CALL_NOTE_PREFIX));
      const removed = callNotes[callNotes.length - 1];
      const prevCall = callNotes.length > 1 ? callNotes[callNotes.length - 2].created_at : null;
      if (removed) setMessages((prev) => prev.filter((m) => m.id !== removed.id));
      setLeads((prev) => prev.map((l) => (l.uid === uid ? { ...l, last_call_at: prevCall } : l)));
      setSelected((prev) => (prev && prev.uid === uid ? { ...prev, last_call_at: prevCall } : prev));
    });
  }

  return (
    <div className={`flex md:h-screen ${isOwner ? "h-[calc(100dvh-7.5rem)]" : "h-[100dvh]"}`}>
      <div
        className={`${mobileChat ? "hidden md:block" : "block"} w-full md:w-[320px] shrink-0 border-r border-gray-100 overflow-y-auto bg-white`}
      >
        <div className="px-4 py-3.5 border-b border-gray-100 flex items-center justify-between gap-3">
          <div className="shrink-0">
            <h1 className="text-base font-bold text-[var(--navy)]">Sales Inbox</h1>
            <p className="text-[11px] text-gray-500">{leads.length} conversations</p>
          </div>
          {/* Agents have no sidebar, so their sign-out lives here. */}
          {!isOwner && (
            <div className="min-w-0 text-right">
              <div className="text-[12px] font-semibold truncate">{agentName}</div>
              <div className="flex gap-2 justify-end">
                <a href="/account" className="text-[11px] text-gray-500 hover:text-[var(--navy)]">
                  تغيير الباسورد
                </a>
                <button onClick={signOut} className="text-[11px] text-gray-500 hover:text-[var(--navy)]">
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>
        {leads.map((lead) => (
          <button
            key={lead.uid}
            onClick={() => selectLead(lead)}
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
                  <span className="text-[10px] bg-[var(--accent)] text-white rounded-full px-1.5 py-0.5 shrink-0 min-w-[18px] text-center">
                    {lead.unread_count}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-gray-400 truncate">{lead.track || lead.phone}</div>
              {lead.course_interest && (
                <div className="text-[11px] text-[var(--accent)] truncate mt-0.5" dir="rtl">🎓 {lead.course_interest}</div>
              )}
              {lead.needs_followup && (
                <div
                  className="mt-1 inline-block text-[10px] font-semibold text-amber-700 bg-amber-100 rounded px-1.5 py-0.5 truncate max-w-full"
                  title={lead.followup_reason ?? undefined}
                >
                  يحتاج متابعة
                </div>
              )}
            </div>
          </button>
        ))}
        {leads.length === 0 && <p className="px-4 py-6 text-sm text-gray-400">No conversations yet.</p>}
      </div>

      <div className={`${mobileChat ? "flex" : "hidden"} md:flex flex-col flex-1 min-w-0 w-full`}>
        {selected ? (
          <>
            <div className="px-3 md:px-5 py-3 md:py-3.5 border-b border-gray-100 bg-white flex items-center justify-between gap-2 md:gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={closeMobileChat}
                  aria-label="Back to conversations"
                  className="md:hidden -ms-1 w-9 h-9 shrink-0 flex items-center justify-center rounded-full text-[var(--navy)] hover:bg-gray-100"
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M15 5l-7 7 7 7" />
                  </svg>
                </button>
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[var(--navy)] to-[var(--accent)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {(selected.name || selected.phone || "?")[0]?.toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">{selected.name || selected.uid}</div>
                  <div className="text-[11px] text-gray-500 truncate">
                    {selected.phone}
                    {selected.needs_followup && (
                      <span className="ms-2 text-amber-700 font-semibold">• يحتاج متابعة</span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 md:gap-3 shrink-0">
                <button
                  onClick={logCall}
                  disabled={calling}
                  title={selected.last_call_at ? `آخر اتصال: ${timeAgo(selected.last_call_at)}` : "سجّل اتصال تليفوني"}
                  className="flex items-center gap-1 text-[12px] font-semibold text-[var(--navy)] border border-gray-200 rounded-full px-3 py-1.5 hover:bg-gray-50 disabled:opacity-60"
                >
                  📞 اتصال
                  {selected.last_call_at && (
                    <span className="hidden md:inline text-gray-400 font-normal">· {timeAgo(selected.last_call_at)}</span>
                  )}
                </button>
                {selected.last_call_at && (
                  <button
                    onClick={undoCall}
                    disabled={calling}
                    title="إلغاء آخر اتصال (لو اتداس بالغلط)"
                    className="text-[11.5px] text-gray-500 hover:text-[var(--danger)] disabled:opacity-60"
                  >
                    ↩ إلغاء
                  </button>
                )}
                {isOwner && (
                  <a href={`/leads/${selected.uid}`} className="text-[12px] text-[var(--accent)] font-semibold">
                    View full profile →
                  </a>
                )}
              </div>
            </div>

            {(selected.needs_followup || selected.sales_brief || selected.course_interest) && (
              <div dir="rtl" className="px-5 py-3 border-b border-gray-100 bg-amber-50/60 text-[12.5px] leading-relaxed flex flex-col gap-1">
                {selected.course_interest && (
                  <div><span className="font-semibold">🎓 مهتم بـ:</span> {selected.course_interest}</div>
                )}
                {selected.needs_followup && selected.followup_reason && (
                  <div><span className="font-semibold text-amber-800">⚠️ سبب المتابعة:</span> {selected.followup_reason}</div>
                )}
                {selected.sales_brief && (
                  <div className="whitespace-pre-line"><span className="font-semibold">📝 ملخص للسيلز:</span> {selected.sales_brief}</div>
                )}
                {selected.next_action && (
                  <div><span className="font-semibold">👉 الخطوة الجاية:</span> {selected.next_action}</div>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-3 md:px-5 py-4 flex flex-col gap-3 bg-[var(--background)]">
              {loading && <p className="text-xs text-gray-400">Loading…</p>}
              {messages.map((m) => {
                const isCallNote = m.text?.startsWith(CALL_NOTE_PREFIX);
                if (isCallNote) {
                  return (
                    <div key={m.id} className="self-center text-[11px] text-gray-500 bg-gray-100 rounded-full px-3 py-1">
                      📞 {m.text.replace(CALL_NOTE_PREFIX, "").trim()}
                    </div>
                  );
                }
                return (
                  <div
                    key={m.id}
                    className={`max-w-[85%] md:max-w-[65%] rounded-2xl px-3.5 py-2.5 text-[13px] ${
                      m.role === "user"
                        ? "bg-white self-start rounded-bl-sm"
                        : m.role === "sales"
                          ? "bg-[var(--accent)] text-white self-end rounded-br-sm"
                          : "bg-[#eef1ff] self-end rounded-br-sm"
                    }`}
                  >
                    {m.role !== "user" && (
                      <div className="text-[10px] opacity-70 mb-0.5">{m.role === "sales" ? "You" : "Nour (auto)"}</div>
                    )}
                    {m.media_id ? <VoiceNote mediaId={m.media_id} /> : null}
                    {m.text && <div className={m.media_id ? "mt-1" : ""}>{m.text}</div>}
                    {m.role === "sales" && (
                      <div className="flex justify-end mt-0.5">
                        <StatusTicks status={m.status} />
                      </div>
                    )}
                  </div>
                );
              })}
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
