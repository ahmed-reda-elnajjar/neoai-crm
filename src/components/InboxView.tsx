"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { splitPastEvents } from "@/lib/pastEvents";
import type { LeadOverview, Message } from "@/lib/types";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import { onLeadMove } from "@/lib/leadMoves";
import { formatPhone, leadPhone, SOURCE_LABEL } from "@/lib/phone";

const CALL_NOTE_PREFIX = "__call__";
const NOTE_PREFIX = "__note__";

const QUICK: { key: string; label: string; tone: string; needsTime?: boolean }[] = [
  { key: "not_interested", label: "غير مهتم", tone: "bg-red-50 text-red-700 border-red-200" },
  { key: "price_too_high", label: "السعر غير مناسب", tone: "bg-rose-50 text-rose-700 border-rose-200" },
  { key: "needs_call", label: "يحتاج مكالمة", tone: "bg-amber-50 text-amber-800 border-amber-200", needsTime: true },
  { key: "call_done", label: "تمت المكالمة", tone: "bg-sky-50 text-sky-800 border-sky-200" },
  { key: "needs_followup", label: "يحتاج متابعة", tone: "bg-amber-50 text-amber-800 border-amber-200", needsTime: true },
  { key: "subscribed", label: "تم الاشتراك ✓", tone: "bg-emerald-50 text-emerald-800 border-emerald-200" },
];

function inHours(h: number) {
  const d = new Date(Date.now() + h * 3600_000);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
function tomorrowAt(hour: number) {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hour, 0, 0, 0);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

// Adds a message once (realtime and the API reply can both deliver it), in time order.
function addMessage(list: Message[], m: Message) {
  if (list.some((x) => x.id === m.id)) return list;
  return [...list, m].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
}

// "2026-12-03T15:52" in the user's own time zone, for <input type="datetime-local">.
function localNow() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

// Call notes end with "— Name"; the header already shows who made the call.
function stripSignature(text: string) {
  return text.replace(/\n*\s*—\s*[^\n—]+\s*$/, "").trim();
}

function shortTime(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date(Date.now() + 86400_000);
  const t = d.toLocaleTimeString("ar-EG-u-nu-latn", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === today.toDateString()) return `النهارده ${t}`;
  if (d.toDateString() === tomorrow.toDateString()) return `بكرة ${t}`;
  return `${d.toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "numeric" })} ${t}`;
}

function callTime(iso: string) {
  return new Date(iso).toLocaleString("ar-EG-u-nu-latn", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

// WhatsApp-style receipts: 🕓 sending · ✓ sent · ✓✓ delivered · blue ✓✓ seen · ⚠ not delivered.
function StatusTicks({ status, onDark }: { status: Message["status"]; onDark: boolean }) {
  const grey = onDark ? "#ffffffb3" : "#8696a0";
  if ((status as string) === "sending") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={grey} strokeWidth="2.2" strokeLinecap="round" aria-label="بيتبعت">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-[#ff6b6b]" title="الرسالة ما وصلتش للعميل">
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="#ff5c5c" />
          <path d="M12 7v6M12 16.5v.5" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
        ما وصلتش
      </span>
    );
  }
  const double = status === "delivered" || status === "read";
  const color = status === "read" ? "#53bdeb" : grey;
  const label = status === "read" ? "العميل شافها" : status === "delivered" ? "وصلت" : "اتبعتت";
  return (
    <svg width={double ? 17 : 12} height="11" viewBox={double ? "0 0 17 11" : "0 0 12 11"} fill="none" aria-label={label}>
      <title>{label}</title>
      {double ? (
        <>
          <path d="M1 6l3.2 3.2L11 2" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M6.5 8.6l.6.6L14 2" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <path d="M1 6l3.2 3.2L11 2" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

type Att = { kind: "image" | "video" | "audio" | "file"; name: string; src: string | null; rest: string };

// Attachments sent from the CRM are stored as "📎 name\ncaption\n[media:ID]".
function parseAttachment(text: string | null): Att | null {
  if (!text) return null;
  const m = /^(🖼|🎬|📎|🎤) (.+)/u.exec(text);
  if (!m) return null;
  const id = /\[media:([^\]]+)\]/.exec(text)?.[1] ?? null;
  const path = /\[file:([^\]]+)\]/.exec(text)?.[1] ?? null;
  const lines = text.replace(/\n?\[(media|file):[^\]]+\]/, "").split("\n");
  const kind = m[1] === "🖼" ? "image" : m[1] === "🎬" ? "video" : m[1] === "🎤" ? "audio" : "file";
  const src = id ? `/api/media/${id}` : path ? `/api/file?path=${encodeURIComponent(path)}` : null;
  return { kind, name: m[2], src, rest: lines.slice(1).join("\n").trim() };
}

function Attachment({ att, light }: { att: Att; light: boolean }) {
  const src = att.src;
  if (att.kind === "image" && src)
    return (
      <a href={src} target="_blank" rel="noopener" className="block -mx-1 -mt-0.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={att.name} loading="lazy" className="rounded-xl max-h-72 w-full object-cover bg-black/10" />
      </a>
    );
  if (att.kind === "audio" && src)
    return (
      <audio controls preload="none" className="h-9 max-w-[240px] -mx-1">
        <source src={src} />
      </audio>
    );
  if (att.kind === "video" && src) return <video src={src} controls preload="none" className="rounded-xl max-h-72 w-full -mx-1" />;
  return (
    <a
      href={src ?? undefined}
      target="_blank"
      rel="noopener"
      className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 -mx-1 ${light ? "bg-white/15" : "bg-black/[0.05]"}`}
    >
      <span className="text-[22px]" aria-hidden="true">📄</span>
      <span className="min-w-0 truncate font-medium" dir="auto">{att.name}</span>
      {!src && <span className="text-[11px] opacity-70 shrink-0">بيتبعت…</span>}
    </a>
  );
}

// What kind of WhatsApp media a stored message holds, from the label the bot saves.
function mediaKind(text: string | null | undefined): "image" | "video" | "file" | "audio" {
  const t = (text ?? "").trim();
  if (t.startsWith("🖼") || t.startsWith("[image]") || t.startsWith("[أرسل صورة]")) return "image";
  if (t.startsWith("🎬") || t.startsWith("[video]")) return "video";
  if (t.startsWith("📄") || t.startsWith("📎") || t.startsWith("[document]") || t.startsWith("[أرسل ملف]")) return "file";
  return "audio";
}

function MediaBlock({ mediaId, text }: { mediaId: string; text: string | null }) {
  const src = `/api/media/${mediaId}`;
  const kind = mediaKind(text);
  if (kind === "image") {
    return (
      <a href={src} target="_blank" rel="noopener noreferrer" className="block -mx-1 mb-1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="صورة من العميل" loading="lazy" className="max-h-72 max-w-[260px] rounded-lg object-cover bg-black/5" />
      </a>
    );
  }
  if (kind === "video") {
    return <video controls preload="metadata" src={src} className="max-h-72 max-w-[260px] rounded-lg -mx-1 mb-1" />;
  }
  if (kind === "file") {
    return (
      <a href={src} target="_blank" rel="noopener noreferrer" className="mb-1 inline-flex items-center gap-2 rounded-lg bg-black/5 px-3 py-2 underline-offset-2 hover:underline">
        <span aria-hidden="true">📄</span> فتح الملف
      </a>
    );
  }
  return <VoiceNote mediaId={mediaId} />;
}

function VoiceNote({ mediaId }: { mediaId: string }) {
  return (
    <audio controls preload="none" className="h-9 max-w-[230px] -mx-1">
      <source src={`/api/media/${mediaId}`} />
    </audio>
  );
}

// "2026-12-07" in the viewer's own time zone.
function localDay(d: Date | string) {
  return new Date(d).toLocaleDateString("en-CA");
}
function dayLabel(day: string) {
  const today = localDay(new Date());
  const yest = localDay(new Date(Date.now() - 86400_000));
  if (day === today) return "النهارده";
  if (day === yest) return "امبارح";
  return new Date(`${day}T12:00:00`).toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long", day: "numeric", month: "numeric" });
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

const ALL = "__all__";
const NO_COURSE = "غير محدد";

// The course a lead belongs to: what they picked on the website form,
// else what the AI understood from the chat.
function courseOf(l: LeadOverview) {
  return (l.track || l.course_interest || NO_COURSE).trim();
}

function courseTabs(leads: LeadOverview[]) {
  const counts = new Map<string, number>();
  for (const l of leads) counts.set(courseOf(l), (counts.get(courseOf(l)) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => (a[0] === NO_COURSE ? 1 : b[0] === NO_COURSE ? -1 : b[1] - a[1]))
    .map(([key, count]) => ({ key, label: key, count }));
}

const AVATAR_COLORS = ["#FF6A13", "#0B1433", "#34B7F1", "#7F66FF", "#E0541A", "#2A3F86"];

function Avatar({ name, size }: { name: string; size: number }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden="true"
      className="shrink-0 rounded-full text-white font-bold flex items-center justify-center"
      style={{ width: size, height: size, fontSize: size * 0.38, background: AVATAR_COLORS[h % AVATAR_COLORS.length] }}
    >
      {name[0]?.toUpperCase()}
    </span>
  );
}

function msgTime(iso: string | null | undefined) {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function listTime(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return msgTime(iso);
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "أمس";
  if (now.getTime() - d.getTime() < 6 * 86400000) return d.toLocaleDateString("ar-EG", { weekday: "long" });
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit" });
}

export type TeamMember = { user_id: string; name: string; role: string };
const EVERYONE = "__everyone__";
const UNASSIGNED = "__none__";
const MINE = "__mine__";

// Phone under the name in the chat header. WhatsApp hides the number of customers
// who use a username; then we show the number found from the form / chat, or a badge.
function HeaderPhone({ lead, onDial }: { lead: LeadOverview; onDial?: () => void }) {
  const p = leadPhone(lead);
  const badge = (
    <span
      title="العميل عامل username على واتساب، فواتساب مش بيبعت رقمه"
      className="inline-block align-middle px-1.5 py-px rounded-full bg-white/15 border border-white/25 text-[11px] font-semibold text-white/90"
      dir="rtl"
    >
      رقم مخفي – username
    </span>
  );
  if (!p.phone) return badge;
  return (
    <>
      <a href={`tel:+${p.phone}`} onClick={onDial} dir="ltr" className="hover:underline">
        {formatPhone(p.phone)}
      </a>
      {p.hidden && p.source && p.source !== "whatsapp" && (
        <span className="ms-1.5 text-white/60" dir="rtl">
          ({SOURCE_LABEL[p.source]})
        </span>
      )}
      {p.hidden && <span className="ms-1.5">{badge}</span>}
    </>
  );
}

export function InboxView({
  leads: initialLeads,
  isOwner,
  canAssignOwner = false,
  agentName: _agentName,
  team = [],
  initialUid,
  partner,
  hideUids,
}: {
  leads: LeadOverview[];
  isOwner: boolean;
  canAssignOwner?: boolean;
  agentName: string;
  team?: TeamMember[];
  initialUid?: string;
  // Partner inbox (e.g. SmarThinkerz): only the customers that partner brought.
  partner?: { slug: string; name: string; logo?: string; uids: string[] };
  // Main Sales Inbox: partner customers to leave out (they are worked in the partner's inbox).
  hideUids?: string[];
}) {
  // Kept fresh every 30s so new partner registrations show up without a reload.
  const partnerUids = useRef<Set<string> | null>(partner ? new Set(partner.uids) : null);
  const partnerSlug = partner?.slug;
  const hidden = useRef<Set<string> | null>(hideUids ? new Set(hideUids) : null);
  const hiding = !!hideUids;
  const [leads, setLeads] = useState<LeadOverview[]>(initialLeads);
  const opened = initialUid ? initialLeads.find((l) => l.uid === initialUid) : undefined;
  const [selected, setSelected] = useState<LeadOverview | null>(opened ?? initialLeads[0] ?? null);
  // Phones show one pane at a time: the list, or the open chat (full screen).
  // Opened from a link (/inbox?uid=…) → go straight to that chat.
  const [mobileChat, setMobileChat] = useState(!!opened);
  const [course, setCourse] = useState<string>(ALL);
  const [quick, setQuick] = useState<"all" | "unread" | "followup">("all");
  const [query, setQuery] = useState("");
  // "Who did I call on day X": "" = filter off, else "YYYY-MM-DD".
  const [calledDay, setCalledDay] = useState("");
  // Every call day per lead (from crm_lead_activity, loaded when the filter is first used).
  const [callDays, setCallDays] = useState<Map<string, Set<string>> | null>(null);
  const [owner, setOwner] = useState<string>(EVERYONE);
  const [assigning, startAssign] = useTransition();
  // Call log panel (opened by the "اتصال" button)
  const [callOpen, setCallOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [timeFor, setTimeFor] = useState<string | null>(null);
  const [timeAt, setTimeAt] = useState("");
  const [statusBusy, setStatusBusy] = useState(false);
  const [callNote, setCallNote] = useState("");
  const [callAt, setCallAt] = useState("");
  const [nextCall, setNextCall] = useState(""); // when the customer asked to be called again
  const [callErr, setCallErr] = useState<string | null>(null);
  const [aiBusy, startAi] = useTransition();
  const pausingRef = useRef<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [calling, startCall] = useTransition();
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const retryFns = useRef(new Map<number, () => void>());
  const selectedRef = useRef<LeadOverview | null>(selected);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  // Per-conversation stream: loads history for the open thread and appends
  // new messages to it as they arrive.
  const openUid = selected?.uid ?? null;
  useEffect(() => {
    if (!openUid) return;
    let cancelled = false;
    setLoading(true);
    const supabase = createClient();
    const uid = openUid;

    // Fresh copy from the database, keeping bubbles that are still being sent.
    const pull = async (first: boolean) => {
      const { data } = await supabase.rpc("crm_lead_messages", { p_uid: uid });
      if (cancelled || !data) return;
      setMessages((prev) => {
        const pending = prev.filter((m) => m.id < 0 && m.uid === uid);
        const fresh = data as Message[];
        if (!first && pending.length === 0 && prev.length === fresh.length && prev[prev.length - 1]?.status === fresh[fresh.length - 1]?.status) return prev;
        return [...fresh, ...pending];
      });
      if (first) setLoading(false);
    };
    pull(true).then(() =>
      fetch("/api/inbox/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid }),
      }),
    );
    // Safety net next to realtime: new messages / ticks show within ~3s even if the live stream drops.
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") pull(false);
    }, 3000);

    const channel = supabase
      .channel(`messages-${uid}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "wa_bot", table: "messages", filter: `uid=eq.${uid}` },
        (payload) => setMessages((prev) => addMessage(prev, payload.new as Message)),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "wa_bot", table: "messages", filter: `uid=eq.${uid}` },
        (payload) => {
          const updated = payload.new as Message;
          setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [openUid]);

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

    // Safety net: refresh the list (new customers, unread badges, order, and
    // customers a teammate just took) every 5s and whenever the tab comes back.
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      const { data: rows } = await supabase.rpc("crm_list_leads");
      if (!rows) return;
      const openNow = selectedRef.current?.uid;
      const gone = new Set(splitPastEvents(rows as LeadOverview[]).past.map((l) => l.uid));
      const all = partnerUids.current ? rows : (rows as LeadOverview[]).filter((l) => !gone.has(l.uid) || l.uid === openNow);
      const only = partnerUids.current;
      const skip = hidden.current;
      const data = only
        ? (all as LeadOverview[]).filter((l) => only.has(l.uid))
        : skip
          ? (all as LeadOverview[]).filter((l) => !skip.has(l.uid) || l.uid === selectedRef.current?.uid)
          : all;
      const openId = selectedRef.current?.uid;
      // A teammate took the customer that's open here: close it.
      if (!isOwner && openId && !(data as LeadOverview[]).some((l) => l.uid === openId)) {
        setSelected(null);
        setMobileChat(false);
        alert("العميل ده اتاخد من زميل تاني");
      }
      setLeads(
        (data as LeadOverview[]).map((l) => (l.uid === openId ? { ...l, unread_count: 0 } : l)),
      );
    };
    const timer = setInterval(refresh, 5000);
    // A teammate took a customer: drop it now, then let the refresh close the chat if it was open.
    const stopMoves = onLeadMove(({ uid, mine }) => {
      if (!mine && !isOwner) setLeads((prev) => prev.filter((l) => l.uid !== uid));
      void refresh();
    });
    let uidTimer: ReturnType<typeof setInterval> | undefined;
    if (partnerSlug) {
      const loadUids = async () => {
        if (document.visibilityState !== "visible") return;
        const res = await fetch(`/api/partner/uids?slug=${encodeURIComponent(partnerSlug)}`).catch(() => null);
        const body = res && res.ok ? await res.json().catch(() => null) : null;
        if (body?.uids) partnerUids.current = new Set(body.uids as string[]);
      };
      uidTimer = setInterval(loadUids, 30000);
    } else if (hiding) {
      const loadHidden = async () => {
        if (document.visibilityState !== "visible") return;
        const res = await fetch("/api/partner/all-uids").catch(() => null);
        const body = res && res.ok ? await res.json().catch(() => null) : null;
        if (body?.uids) hidden.current = new Set(body.uids as string[]);
      };
      uidTimer = setInterval(loadHidden, 30000);
    }
    document.addEventListener("visibilitychange", refresh);

    return () => {
      clearInterval(timer);
      stopMoves();
      if (uidTimer) clearInterval(uidTimer);
      document.removeEventListener("visibilitychange", refresh);
      supabase.removeChannel(channel);
    };
  }, [isOwner, partnerSlug, hiding]);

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
    setCallOpen(false);
    if (window.matchMedia("(max-width: 767px)").matches && !mobileChat) {
      window.history.pushState({ ...(window.history.state || {}), crmChat: true }, "");
      setMobileChat(true);
    }
    // Clear the unread badge immediately — /api/inbox/read persists it server-side.
    setLeads((prev) => prev.map((l) => (l.uid === lead.uid ? { ...l, unread_count: 0 } : l)));
  }

  function dropTaken(uid: string, message: string) {
    alert(message);
    setLeads((prev) => prev.filter((l) => l.uid !== uid));
    setSelected((prev) => (prev?.uid === uid ? null : prev));
    setMobileChat(false);
  }

  // A sales agent takes an unassigned customer: it becomes theirs and drops out of
  // every other agent's list. Resolves true when the customer is (now) theirs.
  const [claimingUid, setClaimingUid] = useState<string | null>(null);
  async function claim(uid: string): Promise<boolean> {
    if (isOwner) return true;
    const lead = leads.find((l) => l.uid === uid);
    if (lead?.assigned_agent) return true;
    setClaimingUid(uid);
    try {
      const res = await fetch(`/api/leads/${encodeURIComponent(uid)}/claim`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (body.taken) dropTaken(uid, body.error ?? "");
        else alert(body.error ?? "مقدرتش آخد العميل، جرّب تاني");
        return false;
      }
      const patch = { assigned_agent: (body.userId as string) || "me", assigned_agent_name: (body.name as string) ?? _agentName };
      setLeads((prev) => prev.map((l) => (l.uid === uid ? { ...l, ...patch } : l)));
      setSelected((prev) => (prev && prev.uid === uid ? { ...prev, ...patch } : prev));
      return true;
    } finally {
      setClaimingUid(null);
    }
  }

  // Optimistic: the bubble shows instantly (like WhatsApp), then WhatsApp + DB catch up.
  function afterSent(uid: string, tempId: number, saved: Message | null) {
    setMessages((prev) => {
      const rest = prev.filter((m) => m.id !== tempId);
      return saved ? addMessage(rest, saved) : rest;
    });
    setLeads((prev) =>
      prev.map((l) =>
        l.uid === uid
          ? { ...l, takeover: true, last_message_at: new Date().toISOString(), ...(!isOwner && !l.assigned_agent ? { assigned_agent: "me" } : {}) }
          : l,
      ),
    );
    setSelected((prev) => (prev && prev.uid === uid ? { ...prev, takeover: true } : prev));
  }

  function failed(uid: string, tempId: number, body: { error?: string; taken?: boolean }, retry?: () => void) {
    if (body.taken) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      retryFns.current.delete(tempId);
      return dropTaken(uid, body.error ?? "");
    }
    if (retry) retryFns.current.set(tempId, retry);
    const why = body.error ?? "الرسالة ما اتبعتتش، جرّب تاني";
    setMessages((prev) => prev.map((m) => (m.id === tempId ? ({ ...m, status: "failed", fail_reason: why } as Message) : m)));
  }

  // Failed bubble: send it again (same bubble) …
  function retryMessage(m: Message) {
    const setSending = (on: boolean, reason?: string) =>
      setMessages((prev) =>
        prev.map((x) => (x.id === m.id ? ({ ...x, status: on ? "sending" : "failed", fail_reason: reason } as unknown as Message) : x)),
      );
    if (m.id < 0) {
      const fn = retryFns.current.get(m.id);
      if (!fn) return;
      setSending(true);
      return fn();
    }
    setSending(true);
    fetch("/api/inbox/retry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: m.id }),
    })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (res.ok && body.message) setMessages((prev) => addMessage(prev.filter((x) => x.id !== m.id), body.message as Message));
        else setSending(false, body.error ?? "ما اتبعتتش، جرّب تاني");
      })
      .catch(() => setSending(false, "النت فصل، جرّب تاني"));
  }

  // … or delete it (only messages that never reached the customer).
  function deleteMessage(m: Message) {
    if (!confirm("تمسح الرسالة دي؟ هي ما وصلتش للعميل.")) return;
    setMessages((prev) => prev.filter((x) => x.id !== m.id));
    retryFns.current.delete(m.id);
    if (m.id > 0) {
      fetch(`/api/inbox/retry?id=${m.id}`, { method: "DELETE" }).then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          alert(body.error ?? "ما قدرتش أمسحها");
          setMessages((prev) => addMessage(prev, m));
        }
      });
    }
  }

  // Delete a message the salesperson sent by mistake (voice note, file, text).
  // Removes it from the CRM; WhatsApp can't unsend it from the customer's phone.
  function deleteSent(m: Message) {
    if (!confirm("تمسح الرسالة دي من الـ CRM؟\n\nملحوظة: الواتساب مش بيسمح بمسحها من عند العميل لو كانت وصلته.")) return;
    setMessages((prev) => prev.filter((x) => x.id !== m.id));
    fetch(`/api/inbox/message?id=${m.id}&uid=${encodeURIComponent(m.uid)}`, { method: "DELETE" }).then(async (res) => {
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        alert(body.error ?? "ما قدرتش أمسحها");
        setMessages((prev) => addMessage(prev, m));
      }
    });
  }

  function send() {
    if (!selected || !draft.trim()) return;
    const text = draft;
    const uid = selected.uid;
    const tempId = -Date.now();
    setDraft("");
    setMessages((prev) => [
      ...prev,
      { id: tempId, uid, role: "sales", text, created_at: new Date().toISOString(), status: "sending", media_id: null, wamid: null } as unknown as Message,
    ]);
    const run = () =>
      fetch("/api/inbox/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, text }),
      })
        .then(async (res) => {
          const body = await res.json().catch(() => ({}));
          if (res.ok) afterSent(uid, tempId, body.message ?? null);
          else failed(uid, tempId, body, run);
        })
        .catch(() => failed(uid, tempId, { error: "النت فصل، جرّب تاني" }, run));
    run();
  }

  function sendFile(file: File) {
    if (!selected) return;
    if (file.size > 7 * 1024 * 1024) {
      alert("الملف أكبر من 7 ميجا. ابعته أصغر أو كـ PDF مضغوط.");
      return;
    }
    const uid = selected.uid;
    const caption = draft.trim();
    const tempId = -Date.now();
    setDraft("");
    if (!selected.takeover) setAi(uid, true);
    setMessages((prev) => [
      ...prev,
      { id: tempId, uid, role: "sales", text: `📎 ${file.name}${caption ? `\n${caption}` : ""}`, created_at: new Date().toISOString(), status: "sending", media_id: null, wamid: null } as unknown as Message,
    ]);
    const big = file.size > 3.5 * 1024 * 1024;
    const run = () => {
    const go = big
      ? (async () => {
          // Big file: browser -> private storage, then the server sends WhatsApp a link.
          const supabase = createClient();
          const { data: auth } = await supabase.auth.getSession();
          const me = auth.session?.user.id;
          if (!me) throw new Error("Not signed in");
          const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "file";
          const path = `${me}/${Date.now()}-${safe}`;
          const up = await supabase.storage.from("crm-attachments").upload(path, file, { contentType: file.type || undefined });
          if (up.error) return new Response(JSON.stringify({ error: "الرفع فشل، جرّب تاني." }), { status: 400 });
          return fetch("/api/inbox/send-file", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ uid, path, name: file.name, type: file.type, size: file.size, caption }),
          });
        })()
      : (() => {
          const form = new FormData();
          form.append("uid", uid);
          form.append("caption", caption);
          form.append("file", file);
          return fetch("/api/inbox/send-file", { method: "POST", body: form });
        })();
    go
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (res.ok) afterSent(uid, tempId, body.message ?? null);
        else failed(uid, tempId, body, run);
      })
      .catch(() => failed(uid, tempId, { error: "النت فصل، جرّب تاني" }, run));
    };
    run();
  }

  // WhatsApp only delivers normal messages within 24h of the customer's last message.
  const lastFromCustomer = messages.reduce<string | null>(
    // The website form is saved as a "user" message but isn't a WhatsApp message, so it doesn't open the window.
    (acc, m) =>
      m.role === "user" && m.id > 0 && !m.text?.startsWith("[طلب تسجيل") && (!acc || m.created_at > acc) ? m.created_at : acc,
    null,
  );
  const windowClosed =
    !!selected && !loading && (!lastFromCustomer || Date.now() - new Date(lastFromCustomer).getTime() > 24 * 3600_000);

  function sendReopen() {
    if (!selected) return;
    const uid = selected.uid;
    const tempId = -Date.now();
    setMessages((prev) => [
      ...prev,
      { id: tempId, uid, role: "sales", text: "رسالة متابعة (تيمبلت)…", created_at: new Date().toISOString(), status: "sending", media_id: null, wamid: null } as unknown as Message,
    ]);
    fetch("/api/inbox/send-template", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid }),
    })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (res.ok) afterSent(uid, tempId, body.message ?? null);
        else {
          setMessages((prev) => prev.filter((m) => m.id !== tempId));
          if (body.taken) dropTaken(uid, body.error ?? "");
          else alert(body.error ?? "الرسالة ما اتبعتتش، جرّب تاني");
        }
      })
      .catch(() => {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        alert("النت فصل، جرّب تاني");
      });
  }

  function stopRecording() {
    setRecording(false);
  }

  function sendVoice(file: File) {
    setRecording(false);
    sendFile(file);
  }

  function sendLocation() {
    if (!selected) return;
    setAttachOpen(false);
    const uid = selected.uid;
    const tempId = -Date.now();
    if (!selected.takeover) setAi(uid, true);
    setMessages((prev) => [
      ...prev,
      { id: tempId, uid, role: "sales", text: "📍 موقع المكتب", created_at: new Date().toISOString(), status: "sending", media_id: null, wamid: null } as unknown as Message,
    ]);
    const run = () =>
      fetch("/api/inbox/send-location", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid }),
      })
        .then(async (res) => {
          const body = await res.json().catch(() => ({}));
          if (res.ok) afterSent(uid, tempId, body.message ?? null);
          else failed(uid, tempId, body, run);
        })
        .catch(() => failed(uid, tempId, { error: "النت فصل، جرّب تاني" }, run));
    run();
  }

  function applyStatus(key: string, at?: string) {
    if (!selected) return;
    if (key === "call_done") return void openCall();
    const def = QUICK.find((q) => q.key === key);
    if (def?.needsTime && at === undefined) {
      setTimeFor(key);
      setTimeAt(inHours(1));
      return;
    }
    const uid = selected.uid;
    setTimeFor(null);
    setStatusBusy(true);
    fetch("/api/inbox/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid, status: key, at: at ? new Date(at).toISOString() : null }),
    })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (body.taken) dropTaken(uid, body.error);
          else alert(body.error ?? "ما اتحفظش، جرّب تاني");
          return;
        }
        if (body.message) setMessages((prev) => addMessage(prev, body.message as Message));
        const label = def?.label.replace(" ✓", "") ?? null;
        const patch: Partial<LeadOverview> =
          key === "not_interested" || key === "price_too_high"
            ? { stage: "lost", needs_followup: false, followup_reason: label, followup_at: null }
            : key === "subscribed"
              ? { stage: "confirmed", needs_followup: false, followup_reason: label, followup_at: null }
              : key === "clear"
                ? { needs_followup: false, followup_at: null }
                : { needs_followup: true, followup_reason: label, followup_at: at ? new Date(at).toISOString() : new Date().toISOString() };
        setLeads((prev) => prev.map((l) => (l.uid === uid ? ({ ...l, ...patch } as LeadOverview) : l)));
        setSelected((prev) => (prev && prev.uid === uid ? ({ ...prev, ...patch } as LeadOverview) : prev));
      })
      .finally(() => setStatusBusy(false));
  }

  async function openCall() {
    // Pressing "اتصال" on a new customer makes them yours right away.
    if (selected && !isOwner && !selected.assigned_agent && !(await claim(selected.uid))) return;
    setCallErr(null);
    setCallNote("");
    setCallAt(localNow());
    setNextCall("");
    setCallOpen(true);
  }

  function saveCall() {
    if (!selected) return;
    const uid = selected.uid;
    const next = nextCall ? new Date(nextCall).toISOString() : null;
    if (next && next <= new Date().toISOString()) return setCallErr("ميعاد المكالمة الجاية لازم يكون لسه جاي.");
    setCallErr(null);
    startCall(async () => {
      const res = await fetch("/api/inbox/call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, note: callNote, at: callAt ? new Date(callAt).toISOString() : null, next }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (String(body.error ?? "").startsWith("taken by ")) dropTaken(uid, String(body.error).replace("taken by ", "العميل ده بقى مع "));
        else setCallErr(body.error ?? "ما اتحفظش، جرّب تاني");
        return;
      }
      setCallOpen(false);
      if (body.message) setMessages((prev) => addMessage(prev, body.message as Message));
      if (body.tag) setMessages((prev) => addMessage(prev, body.tag as Message));
      const booked = next && !body.nextError;
      if (body.nextError) alert("المكالمة اتسجلت، بس الميعاد الجاي ما اتحفظش. حطه من زرار «يحتاج مكالمة».");
      else if (!next && selected.needs_followup && selected.followup_reason === "يحتاج مكالمة") applyStatus("clear");
      const at = (body.message?.created_at as string) ?? new Date().toISOString();
      const mine = !isOwner && !selected.assigned_agent ? { assigned_agent: "me" } : {};
      const patch = (l: LeadOverview) => ({
        ...l,
        ...mine,
        ...(booked ? { needs_followup: true, followup_reason: "يحتاج مكالمة", followup_at: next } : {}),
        last_call_at: !l.last_call_at || l.last_call_at < at ? at : l.last_call_at,
      });
      setLeads((prev) => prev.map((l) => (l.uid === uid ? patch(l) : l)));
      setSelected((prev) => (prev && prev.uid === uid ? patch(prev) : prev));
    });
  }

  // Pause Nourhan while a teammate handles the chat, or give it back to her.
  function setAi(uid: string, paused: boolean) {
    const patch = { takeover: paused };
    setLeads((prev) => prev.map((l) => (l.uid === uid ? { ...l, ...patch } : l)));
    setSelected((prev) => (prev && prev.uid === uid ? { ...prev, ...patch } : prev));
    startAi(async () => {
      const res = await fetch("/api/inbox/takeover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, on: paused }),
      });
      if (!res.ok) {
        const back = { takeover: !paused };
        setLeads((prev) => prev.map((l) => (l.uid === uid ? { ...l, ...back } : l)));
        setSelected((prev) => (prev && prev.uid === uid ? { ...prev, ...back } : prev));
      }
    });
  }

  function onDraft(value: string) {
    setDraft(value);
    // First keystroke from a teammate stops Nourhan in this chat.
    if (selected && value.trim() && !selected.takeover && pausingRef.current !== selected.uid) {
      pausingRef.current = selected.uid;
      setAi(selected.uid, true);
    }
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

  function assign(agentId: string) {
    if (!selected) return;
    const uid = selected.uid;
    const name = team.find((t) => t.user_id === agentId)?.name ?? null;
    startAssign(async () => {
      const res = await fetch(`/api/leads/${encodeURIComponent(uid)}/assign`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId: agentId || null }),
      });
      if (!res.ok) {
        alert("مقدرتش أحوّل العميل، جرّب تاني");
        return;
      }
      const current = leads.find((l) => l.uid === uid);
      const fromName = current?.assigned_agent ? current.assigned_agent_name ?? null : null;
      const patch = {
        assigned_agent: agentId || null,
        assigned_agent_name: name,
        ...(fromName && agentId ? { transferred_from_name: fromName, transferred_by_name: null, transferred_at: new Date().toISOString() } : {}),
      };
      setLeads((prev) => prev.map((l) => (l.uid === uid ? { ...l, ...patch } : l)));
      setSelected((prev) => (prev && prev.uid === uid ? { ...prev, ...patch } : prev));
    });
  }

  function openCalledFilter(day: string) {
    setCalledDay(day);
    if (!day || callDays) return;
    createClient()
      .rpc("crm_lead_activity")
      .then(({ data, error }) => {
        if (error || !Array.isArray(data)) return; // falls back to each lead's latest call
        const map = new Map<string, Set<string>>();
        for (const r of data as { uid: string; calls: { at: string }[] | null }[]) {
          map.set(r.uid, new Set((r.calls ?? []).map((c) => localDay(c.at))));
        }
        setCallDays(map);
      });
  }
  const calledOn = (l: LeadOverview, day: string) =>
    !!callDays?.get(l.uid)?.has(day) || (!!l.last_call_at && localDay(l.last_call_at) === day);

  const q = query.trim().toLowerCase();
  // Each filter group's counts follow the other filters, so picking an agent
  // shows how many of theirs are in each course, and picking a course shows
  // how many each agent has in it.
  const ownerOk = (l: LeadOverview, o: string) => {
    if (o === UNASSIGNED) return !l.assigned_agent;
    // A sales agent only ever receives their own + unassigned customers, so any
    // assigned customer in their list is theirs.
    if (o === MINE) return !!l.assigned_agent;
    if (o !== EVERYONE) return l.assigned_agent === o;
    return true;
  };
  const courseOk = (l: LeadOverview, c: string) => c === ALL || courseOf(l) === c;
  const quickOk = (l: LeadOverview, k: string) =>
    k === "unread" ? l.unread_count > 0 : k === "followup" ? !!l.needs_followup : true;
  const restOk = (l: LeadOverview) =>
    (!calledDay || calledOn(l, calledDay)) && (!q || `${l.name ?? ""} ${l.phone ?? ""} ${l.uid}`.toLowerCase().includes(q));
  const forOwner = leads.filter((l) => courseOk(l, course) && quickOk(l, quick) && restOk(l)); // counts on the agent list
  const forCourse = leads.filter((l) => ownerOk(l, owner) && quickOk(l, quick) && restOk(l)); // counts on the course tabs
  const forQuick = leads.filter((l) => ownerOk(l, owner) && courseOk(l, course) && restOk(l)); // counts on All / Unread / Follow-up
  const courses = courseTabs(forCourse);
  // Keep the selected course tab visible even if it has 0 under this filter.
  if (course !== ALL && !courses.some((c) => c.key === course)) courses.push({ key: course, label: course, count: 0 });
  const unreadCount = forQuick.filter((l) => l.unread_count > 0).length;
  const followupCount = forQuick.filter((l) => l.needs_followup).length;
  const visible = forQuick.filter((l) => quickOk(l, quick));

  return (
    <div className="flex md:h-screen md:p-4 md:gap-3.5 max-md:fixed max-md:inset-x-0 max-md:top-14 max-md:bottom-16 max-md:z-10">
      {/* Conversations list */}
      <section
        aria-label="Conversations"
        className={`${mobileChat ? "hidden md:flex" : "flex"} wa-glass flex-col w-full md:w-[360px] shrink-0 md:rounded-[26px] overflow-hidden`}
      >
        <div className="px-4 md:px-[18px] pt-4 md:pt-5 pb-3 flex flex-col gap-3 border-b border-black/5">
          <div className="flex items-baseline justify-between gap-3">
            {partner ? (
              <h1 className="flex items-center gap-2 text-[20px] md:text-[22px] font-bold tracking-[-0.5px] text-[#111B21]">
                {partner.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={partner.logo} alt={partner.name} className="h-6 w-auto" />
                ) : (
                  partner.name
                )}
                <span className="text-[#54656F] font-semibold">Inbox</span>
              </h1>
            ) : (
              <h1 className="text-[22px] md:text-[26px] font-bold tracking-[-0.5px] text-[#111B21]">Chats</h1>
            )}
            <span className="text-[13px] text-[#54656F]">{leads.length} conversations</span>
          </div>

          <label className="flex items-center gap-2 h-10 px-3.5 rounded-xl bg-black/[0.05]">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#54656F" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or phone"
              className="flex-1 min-w-0 bg-transparent outline-none text-sm text-[#111B21] placeholder:text-[#667781]"
            />
          </label>

          {isOwner && team.length > 0 && (
            <label className="flex items-center gap-2 text-[13px] text-[#54656F]">
              <span className="shrink-0">Agent</span>
              <select
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-black/[0.05] text-[#111B21] outline-none"
              >
                <option value={EVERYONE}>Everyone ({forOwner.length})</option>
                <option value={UNASSIGNED}>Unassigned ({forOwner.filter((l) => !l.assigned_agent).length})</option>
                {team.map((t) => (
                  <option key={t.user_id} value={t.user_id}>
                    {t.name} ({forOwner.filter((l) => l.assigned_agent === t.user_id).length})
                  </option>
                ))}
              </select>
            </label>
          )}

          {!isOwner && (() => {
            const mine = forOwner.filter((l) => l.assigned_agent);
            const open = forOwner.filter((l) => !l.assigned_agent);
            const unreadOf = (list: LeadOverview[]) => list.filter((l) => l.unread_count > 0).length;
            const opts: { key: string; label: string; hint: string; list: LeadOverview[] }[] = [
              { key: MINE, label: "My customers", hint: "Assigned to you only", list: mine },
              { key: UNASSIGNED, label: "Unassigned", hint: "Open to everyone — first to reply takes it", list: open },
              { key: EVERYONE, label: "All", hint: "Yours + unassigned", list: forOwner },
            ];
            return (
              <div className="flex flex-col gap-1.5">
                <div role="tablist" aria-label="Whose customers" className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/[0.05]">
                  {opts.map((o) => {
                    const on = owner === o.key;
                    const unread = unreadOf(o.list);
                    return (
                      <button
                        key={o.key}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => setOwner(o.key)}
                        className={`h-12 rounded-lg flex flex-col items-center justify-center leading-tight transition-colors ${
                          on ? "bg-white shadow-sm text-[var(--accent-text)]" : "text-[#54656F] hover:bg-white/60"
                        }`}
                      >
                        <span className="text-[13px] font-semibold">
                          {o.label} <span className="font-normal text-[#667781]">({o.list.length})</span>
                        </span>
                        {unread > 0 ? (
                          <span className="mt-0.5 text-[10px] font-bold text-white bg-[var(--accent)] rounded-full px-1.5">
                            {unread} unread
                          </span>
                        ) : (
                          <span className="mt-0.5 text-[10px] text-[#667781]">no unread</span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#667781] px-1">{opts.find((o) => o.key === owner)?.hint}</p>
              </div>
            );
          })()}

          {/* One tab per course the leads registered for */}
          <div role="tablist" aria-label="Course" className="wa-tabs flex gap-1.5 overflow-x-auto -mx-4 md:-mx-[18px] px-4 md:px-[18px]">
            {[{ key: ALL, label: "All courses", count: forCourse.length }, ...courses].map((c) => {
              const on = course === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setCourse(c.key)}
                  className={`shrink-0 h-8 px-3 rounded-full text-[13px] flex items-center gap-1.5 transition-colors ${
                    on ? "bg-[var(--accent)] text-white font-semibold" : "bg-black/[0.05] text-[#111B21] hover:bg-black/[0.08]"
                  }`}
                >
                  <span dir="auto">{c.label}</span>
                  <span className={`text-[11px] ${on ? "opacity-85" : "text-[#667781]"}`}>{c.count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex gap-4 text-[12px] font-semibold">
            {(
              [
                ["all", `All ${forQuick.length}`],
                ["unread", `Unread ${unreadCount}`],
                ["followup", `Follow-up ${followupCount}`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setQuick(key)}
                className={quick === key ? "text-[var(--accent-text)]" : "text-[#667781] hover:text-[#111B21]"}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => openCalledFilter(calledDay ? "" : localDay(new Date()))}
              className={calledDay ? "text-[#0B5CAD]" : "text-[#667781] hover:text-[#111B21]"}
            >
              📞 اتكلمت معاهم
            </button>
          </div>

          {calledDay && (
            <div dir="rtl" className="flex flex-wrap items-center gap-1.5 text-[12px] bg-[#0B5CAD]/[0.06] rounded-xl px-2.5 py-2">
              <span className="font-semibold text-[#0B5CAD]">
                اتكلمت معاهم {dayLabel(calledDay)}: {visible.length}
              </span>
              <span className="flex-1" />
              {[0, 1].map((back) => {
                const d = localDay(new Date(Date.now() - back * 86400_000));
                return (
                  <button
                    key={back}
                    type="button"
                    onClick={() => openCalledFilter(d)}
                    className={`h-7 px-2.5 rounded-full ${calledDay === d ? "bg-[#0B5CAD] text-white" : "bg-white text-[#111B21]"}`}
                  >
                    {back === 0 ? "النهارده" : "امبارح"}
                  </button>
                );
              })}
              <input
                type="date"
                value={calledDay}
                max={localDay(new Date())}
                onChange={(e) => e.target.value && openCalledFilter(e.target.value)}
                className="h-7 px-1.5 rounded-lg bg-white text-[12px] outline-none"
                aria-label="اختار اليوم"
              />
              <button type="button" onClick={() => setCalledDay("")} className="h-7 px-2 text-[#54656F]" aria-label="إلغاء الفلتر">
                ✕
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-0.5">
          {visible.map((lead) => {
            const active = selected?.uid === lead.uid;
            return (
              <button
                key={lead.uid}
                onClick={() => selectLead(lead)}
                className={`w-full text-left flex items-center gap-3 px-3 py-2.5 rounded-2xl transition-colors ${
                  active ? "bg-[var(--accent-soft)]" : "hover:bg-black/[0.035]"
                }`}
              >
                <Avatar name={lead.name || lead.phone || "?"} size={44} />
                <span className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <span className="flex justify-between items-baseline gap-2">
                    <span className="min-w-0 flex items-center gap-1.5">
                      <span className="text-[15px] font-semibold truncate text-[#111B21]">{lead.name || lead.uid}</span>
                      {lead.last_call_at && (
                        <span
                          className="shrink-0 text-[10.5px] font-semibold text-[#0B5CAD] bg-[#0B5CAD]/10 rounded-full px-1.5 py-0.5"
                          title={`آخر مكالمة: ${callTime(lead.last_call_at)}`}
                        >
                          📞 {shortTime(lead.last_call_at)}
                        </span>
                      )}
                    </span>
                    <span className={`text-[11px] shrink-0 ${lead.unread_count > 0 ? "text-[var(--accent-text)] font-semibold" : "text-[#667781]"}`}>
                      {listTime(lead.last_message_at)}
                    </span>
                  </span>
                  <span className="flex justify-between items-center gap-2">
                    <span className="text-[13px] text-[#667781] truncate" dir="auto">
                      {lead.track || lead.course_interest || (leadPhone(lead).phone ? formatPhone(leadPhone(lead).phone!) : "رقم مخفي – username")}
                    </span>
                    {lead.unread_count > 0 && (
                      <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-[var(--accent)] text-white text-[11px] font-bold flex items-center justify-center">
                        {lead.unread_count}
                      </span>
                    )}
                  </span>
                  {(lead.needs_followup || lead.transferred_from_name || (isOwner && team.length > 0) || (!isOwner && !lead.assigned_agent)) && (
                    <span className="flex gap-1.5 flex-wrap">
                      {!isOwner && !lead.assigned_agent && (
                        <>
                          <span className="text-[11px] font-semibold text-[#0B5CAD] bg-[#0B5CAD]/10 rounded-full px-2 py-0.5">جديد</span>
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (claimingUid !== lead.uid) void claim(lead.uid);
                            }}
                            onKeyDown={(e) => {
                              if (e.key !== "Enter" && e.key !== " ") return;
                              e.preventDefault();
                              e.stopPropagation();
                              if (claimingUid !== lead.uid) void claim(lead.uid);
                            }}
                            title="العميل هيبقى بتاعك ويختفي من عند باقي السيلز"
                            className={`text-[11px] font-bold text-white bg-[#0B5CAD] hover:bg-[#094a8c] rounded-full px-2.5 py-0.5 cursor-pointer ${claimingUid === lead.uid ? "opacity-60" : ""}`}
                          >
                            {claimingUid === lead.uid ? "..." : "خده ليا ✋"}
                          </span>
                        </>
                      )}
                      {isOwner && team.length > 0 && (
                        <span
                          className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${
                            lead.assigned_agent ? "text-[var(--accent-text)] bg-[var(--accent-soft)]" : "text-[#54656F] bg-black/[0.05]"
                          }`}
                        >
                          {lead.assigned_agent_name || "Unassigned"}
                        </span>
                      )}
                      {lead.transferred_from_name && (
                        <span
                          className="text-[11px] font-semibold text-[#5B3FA8] bg-[#5B3FA8]/10 rounded-full px-2 py-0.5"
                          dir="ltr"
                          title={`${lead.transferred_by_name ? `حوّله ${lead.transferred_by_name}` : ""}${lead.transferred_at ? ` · ${shortTime(lead.transferred_at)}` : ""}`}
                        >
                          ↪ {lead.transferred_from_name} → {lead.assigned_agent_name || "—"}
                        </span>
                      )}
                      {lead.needs_followup && (
                        <span
                          className="text-[11px] font-semibold text-[#7A5200] bg-[#FFC400]/25 rounded-full px-2 py-0.5"
                          title={lead.followup_at ? callTime(lead.followup_at) : undefined}
                        >
                          {lead.followup_reason && lead.followup_reason.length <= 16 ? lead.followup_reason : "يحتاج متابعة"}
                          {lead.followup_at && new Date(lead.followup_at) > new Date() ? ` · ${shortTime(lead.followup_at)}` : ""}
                        </span>
                      )}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
          {visible.length === 0 && (
            <p className="px-4 py-8 text-sm text-[#667781] text-center">
              {leads.length === 0 ? "No conversations yet." : "No conversations match this filter."}
            </p>
          )}
        </div>
      </section>

      {/* Open conversation */}
      <section
        aria-label={selected ? `Conversation with ${selected.name || selected.uid}` : "Conversation"}
        className={`${mobileChat ? "flex" : "hidden"} md:flex wa-glass flex-col flex-1 min-w-0 w-full md:rounded-[26px] overflow-hidden`}
      >
        {selected ? (
          <>
            <header className="h-16 md:h-[72px] shrink-0 px-2 md:px-5 flex items-center justify-between gap-2 md:gap-3 bg-[var(--navy)] text-white">
              <div className="flex items-center gap-2.5 md:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={closeMobileChat}
                  aria-label="Back to conversations"
                  className="md:hidden w-10 h-10 shrink-0 flex items-center justify-center rounded-full hover:bg-white/10"
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M15 5l-7 7 7 7" />
                  </svg>
                </button>
                <Avatar name={selected.name || selected.phone || "?"} size={42} />
                <div className="min-w-0">
                  <div className="text-[15px] md:text-base font-semibold truncate">{selected.name || selected.uid}</div>
                  <div className="text-[12px] text-white/75 truncate">
                    <HeaderPhone lead={selected} onDial={!isOwner && !selected.assigned_agent ? () => claim(selected.uid) : undefined} />
                    {(selected.track || selected.course_interest) && (
                      <span className="hidden md:inline" dir="auto"> · {selected.track || selected.course_interest}</span>
                    )}
                    {selected.needs_followup && (
                      <span className="ms-2 text-[#FFD279] font-semibold">
                        • {selected.followup_reason && selected.followup_reason.length <= 16 ? selected.followup_reason : "يحتاج متابعة"}
                        {selected.followup_at ? ` ${shortTime(selected.followup_at)}` : ""}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 md:gap-3 shrink-0">
                {!isOwner && !selected.assigned_agent && (
                  <button
                    onClick={() => void claim(selected.uid)}
                    disabled={claimingUid === selected.uid}
                    title="العميل هيبقى بتاعك ويختفي من عند باقي السيلز"
                    className="h-9 md:h-[38px] px-3 md:px-4 rounded-full bg-[var(--accent)] text-white hover:bg-white hover:text-[var(--accent-text)] text-[13px] font-bold disabled:opacity-60"
                  >
                    {claimingUid === selected.uid ? "..." : "خده ليا"}
                  </button>
                )}
                <button
                  onClick={() => void openCall()}
                  disabled={calling || callOpen || claimingUid === selected.uid}
                  title={selected.last_call_at ? `آخر اتصال: ${timeAgo(selected.last_call_at)}` : "سجّل اتصال تليفوني"}
                  className="h-9 md:h-[38px] px-3 md:px-4 rounded-full border border-white/30 bg-white/10 hover:bg-white/20 text-[13px] font-semibold flex items-center gap-2 disabled:opacity-60"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FF8A3D" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
                  </svg>
                  <span>اتصال</span>
                  {selected.last_call_at && (
                    <span className="hidden md:inline text-white/60 font-normal">· {timeAgo(selected.last_call_at)}</span>
                  )}
                </button>
                {selected.last_call_at && (
                  <button
                    onClick={undoCall}
                    disabled={calling}
                    title="إلغاء آخر اتصال"
                    className="text-[12px] text-white/70 hover:text-white disabled:opacity-60"
                  >
                    تراجع
                  </button>
                )}
                <a href={`/leads/${selected.uid}`} className="text-[13px] text-[#FF8A3D] font-semibold hover:text-white">
                  Profile
                </a>
              </div>
            </header>

            {callOpen && (
              <div className="px-4 md:px-5 py-3 bg-white border-b border-black/5 flex flex-col gap-2.5" dir="rtl">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <span className="text-[14px] font-semibold text-[#111B21]">📞 تسجيل مكالمة</span>
                  <label className="flex items-center gap-2 text-[13px] text-[#54656F]">
                    معاد المكالمة
                    <input
                      type="datetime-local"
                      value={callAt}
                      max={localNow()}
                      onChange={(e) => setCallAt(e.target.value)}
                      className="h-9 px-2 rounded-lg bg-black/[0.05] text-[#111B21] outline-none"
                      dir="ltr"
                    />
                  </label>
                </div>
                <textarea
                  value={callNote}
                  onChange={(e) => setCallNote(e.target.value)}
                  autoFocus
                  rows={3}
                  maxLength={2000}
                  placeholder="اكتب ملاحظاتك عن المكالمة… (العميل قال إيه، اتفقتوا على إيه، الخطوة الجاية)"
                  className="w-full px-3 py-2 rounded-xl bg-black/[0.05] text-[14px] text-[#111B21] outline-none resize-y"
                />
                <div className="flex items-center gap-2 flex-wrap text-[13px] text-[#54656F]">
                  <label className="flex items-center gap-2 flex-wrap font-semibold text-[#111B21]">
                    ⏰ العميل طلب مكالمة تانية؟ (اختياري)
                    <input
                      type="datetime-local"
                      value={nextCall}
                      min={localNow()}
                      onChange={(e) => setNextCall(e.target.value)}
                      className="h-9 px-2 rounded-lg bg-black/[0.05] text-[#111B21] font-normal outline-none"
                      dir="ltr"
                    />
                  </label>
                  <button type="button" onClick={() => setNextCall(inHours(1))} className="h-8 px-3 rounded-full border border-black/10 bg-white text-[12.5px]">بعد ساعة</button>
                  <button type="button" onClick={() => setNextCall(tomorrowAt(11))} className="h-8 px-3 rounded-full border border-black/10 bg-white text-[12.5px]">بكرة 11 ص</button>
                  {nextCall && (
                    <button type="button" onClick={() => setNextCall("")} className="h-8 px-2 text-[12.5px]">من غير ميعاد</button>
                  )}
                  {nextCall && <span className="basis-full text-[12.5px]">هتنزل في «شغلي النهارده» في الميعاد ده، وهيظهرلك ريمايندر.</span>}
                </div>
                {callErr && <span className="text-[12px] text-red-600">{callErr}</span>}
                <div className="flex gap-2">
                  <button
                    onClick={saveCall}
                    disabled={calling}
                    className="h-9 px-4 rounded-full bg-[var(--accent)] text-white text-[13px] font-semibold disabled:opacity-60"
                  >
                    {calling ? "بيتحفظ…" : "حفظ المكالمة"}
                  </button>
                  <button onClick={() => setCallOpen(false)} disabled={calling} className="h-9 px-3 text-[13px] text-[#54656F]">
                    إلغاء
                  </button>
                </div>
              </div>
            )}

            {isOwner && team.length > 0 && (
              <div className="px-4 md:px-5 py-2 bg-white border-b border-black/5 flex items-center gap-2 text-[13px] text-[#54656F]">
                <span>Assigned to</span>
                <select
                  value={selected.assigned_agent ?? ""}
                  onChange={(e) => assign(e.target.value)}
                  disabled={assigning}
                  aria-label="Assign this customer to a teammate"
                  className="h-8 px-2.5 rounded-lg bg-black/[0.05] text-[#111B21] font-semibold outline-none disabled:opacity-60"
                >
                  <option value="">— Unassigned —</option>
                  {team
                    .filter((t) => canAssignOwner || t.role !== "owner" || t.user_id === selected.assigned_agent)
                    .map((t) => (
                      <option key={t.user_id} value={t.user_id} disabled={!canAssignOwner && t.role === "owner"}>
                        {t.name}
                        {t.role === "owner" ? (canAssignOwner ? " (you)" : " (Owner)") : ""}
                      </option>
                    ))}
                </select>
                {assigning && <span className="text-[12px]">Saving…</span>}
              </div>
            )}

            {selected.transferred_from_name && (
              <div className="px-4 md:px-5 py-1.5 bg-[#F3EEFF] border-b border-[#E0D6FA] text-[12.5px] text-[#4A3390] flex flex-wrap items-center gap-x-2" dir="rtl">
                <span className="font-semibold" dir="ltr">↪ {selected.transferred_from_name} → {selected.assigned_agent_name || "—"}</span>
                <span>
                  العميل ده اتحوّل من {selected.transferred_from_name}
                  {selected.transferred_by_name && selected.transferred_by_name !== selected.transferred_from_name ? ` بواسطة ${selected.transferred_by_name}` : ""}
                  {selected.transferred_at ? ` · ${shortTime(selected.transferred_at)}` : ""} — كمّل على نفس المحادثة
                </span>
              </div>
            )}

            {(selected.needs_followup || selected.sales_brief || selected.course_interest) && (
              <div className="px-4 md:px-5 py-2.5 bg-[#FFF8E1] border-b border-[#F3E2A8] text-[12.5px] text-[#5C4400] flex flex-col gap-1" dir="rtl">
                {selected.course_interest && (
                  <div><span className="font-semibold">🎓 مهتم بـ:</span> {selected.course_interest}</div>
                )}
                {selected.needs_followup && selected.followup_reason && (
                  <div><span className="font-semibold">⚠️ سبب المتابعة:</span> {selected.followup_reason}</div>
                )}
                {selected.sales_brief && (
                  <div className="whitespace-pre-line"><span className="font-semibold">📝 ملخص للسيلز:</span> {selected.sales_brief}</div>
                )}
                {selected.next_action && (
                  <div><span className="font-semibold">👉 الخطوة الجاية:</span> {selected.next_action}</div>
                )}
              </div>
            )}

            <div className="wa-wall flex-1 overflow-y-auto px-3 md:px-7 py-4 md:py-5 flex flex-col gap-2">
              {loading && <p className="self-center text-xs text-[#54656F] bg-white/80 rounded-lg px-3 py-1">Loading…</p>}
              {messages.map((m) => {
                if (m.text?.startsWith(NOTE_PREFIX)) {
                  return (
                    <div
                      key={m.id}
                      dir="rtl"
                      className="self-center max-w-[92%] text-[12.5px] text-[#3B4A54] bg-white/95 border border-black/[0.07] rounded-full px-3.5 py-1 shadow-[0_1px_1px_rgba(11,20,26,.06)]"
                    >
                      {m.text.replace(NOTE_PREFIX, "").trim().replace("\n", " ")} · {shortTime(m.created_at)}
                    </div>
                  );
                }
                const isCallNote = m.text?.startsWith(CALL_NOTE_PREFIX);
                if (isCallNote) {
                  return (
                    <div
                      key={m.id}
                      dir="rtl"
                      className="self-center max-w-[92%] md:max-w-[70%] text-[13px] text-[#3B4A54] bg-[#FFF8E1] border border-[#F3E2A8] rounded-xl px-3.5 py-2 shadow-[0_1px_1px_rgba(11,20,26,.08)]"
                    >
                      <div className="text-[12px] font-semibold text-[#7A5200]">📞 مكالمة{m.sent_by_name ? ` · ${m.sent_by_name}` : ""} · {callTime(m.created_at)}</div>
                      <div className="whitespace-pre-line mt-0.5">{m.sent_by_name ? stripSignature(m.text.replace(CALL_NOTE_PREFIX, "").trim()) : m.text.replace(CALL_NOTE_PREFIX, "").trim()}</div>
                    </div>
                  );
                }
                const fromCustomer = m.role === "user";
                const fromSales = m.role === "sales";
                return (
                  <div
                    key={m.id}
                    className={`max-w-[85%] md:max-w-[62%] px-3 pt-2 pb-1.5 text-[14px] leading-[1.55] shadow-[0_1px_1px_rgba(11,20,26,.12)] ${
                      fromCustomer
                        ? "self-start bg-white text-[#111B21] rounded-[16px_16px_16px_4px]"
                        : fromSales
                          ? "self-end bg-[var(--navy)] text-white rounded-[16px_16px_4px_16px]"
                          : "self-end bg-[var(--accent-soft)] text-[#111B21] rounded-[16px_16px_4px_16px]"
                    }`}
                  >
                    {!fromCustomer && (
                      <div className={`flex items-center justify-between gap-3 text-[11px] font-semibold mb-0.5 ${fromSales ? "text-white/75" : "text-[var(--accent-text)]"}`}>
                        <span>{fromSales ? m.sent_by_name || "Sales" : "Nourhan · auto"}</span>
                        {fromSales && m.id > 0 && m.status !== "failed" && (
                          <button
                            type="button"
                            onClick={() => deleteSent(m)}
                            title="مسح الرسالة"
                            aria-label="مسح الرسالة"
                            className="rounded-md px-1.5 py-0.5 text-white/70 hover:text-white hover:bg-white/15"
                          >
                            🗑 مسح
                          </button>
                        )}
                      </div>
                    )}
                    {m.media_id ? <MediaBlock mediaId={m.media_id} text={m.text} /> : null}
                    {(() => {
                      const att = parseAttachment(m.text);
                      return (
                        <>
                          {att && <Attachment att={att} light={fromSales} />}
                          {att?.rest ? (
                            <div dir="auto" className="whitespace-pre-line mt-1">{att.rest}</div>
                          ) : !att && m.text ? (
                            <div dir="auto" className={`whitespace-pre-line ${m.media_id ? "mt-1" : ""}`}>
                              {m.text}
                            </div>
                          ) : null}
                        </>
                      );
                    })()}
                    <div className={`flex justify-end items-center gap-1 mt-0.5 text-[11px] ${fromSales ? "text-white/70" : "text-[#667781]"}`}>
                      {msgTime(m.created_at)}
                      {m.role !== "user" && (m.status || m.wamid) && <StatusTicks status={m.status} onDark={fromSales} />}
                    </div>
                    {m.status === "failed" && m.role === "sales" && (
                      <div className="mt-1.5 rounded-lg bg-black/15 px-2 py-1.5 text-[11.5px] leading-snug">
                        <div dir="rtl" className="text-white/90">
                          {(m as Message & { fail_reason?: string }).fail_reason ??
                            (windowClosed
                              ? "الواتساب رفضها: العميل ما ردّش في آخر 24 ساعة. ابعت «رسالة متابعة» الأول."
                              : "الواتساب رفضها.")}
                        </div>
                        <div dir="rtl" className="mt-1 flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => retryMessage(m)}
                            className="rounded-md bg-white px-2 py-0.5 font-semibold text-[var(--navy)] hover:bg-white/90"
                          >
                            ↻ إعادة الإرسال
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteMessage(m)}
                            className="rounded-md bg-white/20 px-2 py-0.5 font-semibold text-white hover:bg-white/30"
                          >
                            🗑 مسح
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {windowClosed && (
              <div className="px-3 md:px-5 py-2 bg-[#FFF4E5] border-t border-[#F5D9A8] flex items-center justify-between gap-3" dir="rtl">
                <span className="text-[12.5px] text-[#7A4B00] leading-snug">
                  {lastFromCustomer ? "⏰ عدّى أكتر من 24 ساعة من آخر رسالة من العميل" : "⏰ العميل لسه ما بعتش أي رسالة على الواتساب (سجّل من الفورم بس)"}، فالواتساب مش هيوصّل رسايل عادية أو ملفات. ابعت رسالة متابعة الأول، ولما يرد تقدر تكلمه عادي.
                </span>
                <button
                  type="button"
                  onClick={sendReopen}
                  className="h-9 px-3.5 rounded-full bg-[var(--navy)] text-white text-[12.5px] font-semibold shrink-0"
                >
                  ابعت رسالة متابعة
                </button>
              </div>
            )}
            {selected.takeover ? (
              <div className="px-3 md:px-5 py-2 bg-white border-t border-black/5 flex items-center justify-between gap-3" dir="rtl">
                <span className="text-[13px] text-[#54656F]">
                  ⏸ نورهان واقفة في الشات ده — إنت اللي بترد دلوقتي
                </span>
                <button
                  onClick={() => {
                    pausingRef.current = null;
                    setAi(selected.uid, false);
                  }}
                  disabled={aiBusy}
                  title="رجّع نورهان ترد على العميل"
                  className="h-9 px-4 rounded-full bg-[var(--navy)] text-white text-[13px] font-semibold flex items-center gap-2 shrink-0 disabled:opacity-60"
                >
                  <span aria-hidden="true">✨</span> Nourhan AI
                </button>
              </div>
            ) : (
              <div className="px-3 md:px-5 py-1.5 bg-white/70 border-t border-black/5 text-[12px] text-[#667781]" dir="rtl">
                ✨ نورهان بترد أوتوماتيك — أول ما تكتب هتقف لحد ما ترجّعها
              </div>
            )}
            <div className="shrink-0 relative px-3 md:px-4 pt-2.5 md:pt-3 pb-1.5 flex gap-2 md:gap-2.5 items-center border-t border-black/5 bg-white/70">
              <input
                ref={fileRef}
                type="file"
                hidden
                accept="image/jpeg,image/png,video/mp4,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) sendFile(f);
                }}
              />
              {attachOpen && (
                <div className="absolute bottom-[calc(100%+6px)] left-3 z-20 bg-white rounded-2xl shadow-[0_12px_32px_rgba(11,20,26,.18)] border border-black/5 p-1.5 flex flex-col min-w-[190px]" dir="rtl">
                  <button
                    type="button"
                    onClick={() => {
                      setAttachOpen(false);
                      fileRef.current?.click();
                    }}
                    className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-black/[0.04] text-[14px] text-[#111B21]"
                  >
                    <span aria-hidden="true">📄</span> ملف أو صورة
                  </button>
                  <button
                    type="button"
                    onClick={sendLocation}
                    className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-black/[0.04] text-[14px] text-[#111B21]"
                  >
                    <span aria-hidden="true">📍</span> لوكيشن المكتب
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => setAttachOpen((v) => !v)}
                aria-label="Attach"
                aria-expanded={attachOpen}
                title="ملف أو صورة (لحد 7 ميجا) أو لوكيشن المكتب"
                className="w-11 h-11 md:w-[46px] md:h-[46px] shrink-0 rounded-full text-[#54656F] hover:bg-black/[0.05] flex items-center justify-center"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21.4 11.1l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l8-8" />
                </svg>
              </button>
              {recording ? (
                <VoiceRecorder
                  onCancel={stopRecording}
                  onDone={sendVoice}
                />
              ) : (
                <label className="flex-1 min-w-0 h-11 md:h-[46px] flex items-center px-4 md:px-[18px] rounded-full bg-white border border-black/[0.08]">
                  <input
                    value={draft}
                    onChange={(e) => onDraft(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && send()}
                    placeholder="Type a reply…"
                    dir="auto"
                    className="flex-1 min-w-0 bg-transparent outline-none text-sm text-[#111B21] placeholder:text-[#667781]"
                  />
                </label>
              )}
              {!recording && (draft.trim() ? (
                <button
                  onClick={send}
                  aria-label="Send"
                  className="w-11 h-11 md:w-[46px] md:h-[46px] shrink-0 rounded-full bg-[var(--accent)] flex items-center justify-center shadow-[0_6px_16px_rgba(0,168,132,.35)]"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
                  </svg>
                </button>
              ) : (
                <button
                  onClick={() => {
                    if (selected && !selected.takeover) setAi(selected.uid, true);
                    setRecording(true);
                  }}
                  aria-label="Record a voice note"
                  title="سجّل فويس"
                  className="w-11 h-11 md:w-[46px] md:h-[46px] shrink-0 rounded-full bg-[var(--accent)] flex items-center justify-center shadow-[0_6px_16px_rgba(0,168,132,.35)]"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="9" y="3" width="6" height="12" rx="3" />
                    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                  </svg>
                </button>
              ))}
            </div>

            {/* One-tap status, like WhatsApp Business labels */}
            <div className="shrink-0 bg-white/70 px-3 md:px-4 pb-2.5 pt-1" dir="rtl">
              {timeFor ? (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[13px] font-semibold text-[#111B21]">{QUICK.find((q) => q.key === timeFor)?.label} امتى؟</span>
                  <button type="button" onClick={() => applyStatus(timeFor, inHours(1))} className="h-8 px-3 rounded-full border border-black/10 bg-white text-[12.5px]">بعد ساعة</button>
                  <button type="button" onClick={() => applyStatus(timeFor, tomorrowAt(11))} className="h-8 px-3 rounded-full border border-black/10 bg-white text-[12.5px]">بكرة 11 ص</button>
                  <input
                    type="datetime-local"
                    value={timeAt}
                    onChange={(e) => setTimeAt(e.target.value)}
                    className="h-8 px-2 rounded-lg border border-black/10 bg-white text-[12.5px]"
                    dir="ltr"
                  />
                  <button type="button" onClick={() => applyStatus(timeFor, timeAt)} className="h-8 px-3 rounded-full bg-[var(--accent)] text-white text-[12.5px] font-semibold">حفظ</button>
                  <button type="button" onClick={() => setTimeFor(null)} className="h-8 px-2 text-[12.5px] text-[#54656F]">إلغاء</button>
                </div>
              ) : (
                <div className="flex gap-1.5 overflow-x-auto wa-tabs" role="group" aria-label="Customer status">
                  {QUICK.map((q) => {
                    const on =
                      (q.key === "not_interested" && selected.stage === "lost" && selected.followup_reason !== "السعر غير مناسب") ||
                      (q.key === "subscribed" && selected.stage === "confirmed") ||
                      (selected.needs_followup && selected.followup_reason === q.label);
                    return (
                      <button
                        key={q.key}
                        type="button"
                        disabled={statusBusy}
                        onClick={() => applyStatus(q.key)}
                        aria-pressed={on}
                        className={`shrink-0 h-8 px-3 rounded-full border text-[12.5px] font-semibold whitespace-nowrap disabled:opacity-60 ${
                          on ? "bg-[var(--navy)] text-white border-[var(--navy)]" : q.tone
                        }`}
                      >
                        {q.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="wa-wall flex-1 flex items-center justify-center">
            <span className="text-sm text-[#54656F] bg-white/85 rounded-xl px-4 py-2">Select a conversation</span>
          </div>
        )}
      </section>
    </div>
  );
}
