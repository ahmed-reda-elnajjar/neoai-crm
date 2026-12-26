"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { Message } from "@/lib/types";
import { CALL_NOTE_PREFIX, NOTE_PREFIX } from "@/lib/activity";
import { noAnswerMessage } from "@/lib/today";

// The customer's conversation inside "شغلي النهارده", so nobody has to open the inbox to reply.

const time = (iso: string) =>
  new Date(iso).toLocaleString("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" });
const clean = (t: string) => t.replace(/\[file:[^\]]+\]/g, "📎 ملف").trim() || "📎 ملف";

export function TodayChat({ uid, name, canSend, version, onSent }: { uid: string; name: string; canSend: boolean; version: number; onSent: () => void }) {
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [open, setOpen] = useState(true); // WhatsApp's 24-hour window
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<{ bad: boolean; text: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    const supabase = createClient();
    const load = async () => {
      const [m, w] = await Promise.all([supabase.rpc("crm_lead_messages", { p_uid: uid, p_limit: 1000 }), supabase.rpc("crm_window_open", { p_uid: uid })]);
      if (!live) return;
      if (m.error) setInfo({ bad: true, text: "الشات ما فتحش. اعمل Refresh." });
      else setMsgs((m.data ?? []) as Message[]);
      if (!w.error) setOpen(!!w.data);
    };
    void load();
    const timer = setInterval(load, 20_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [uid, version]); // a new version = something was just logged on this customer

  const count = msgs?.length ?? 0;
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [count]);

  async function send(template: boolean) {
    if (!canSend) {
      setInfo({ bad: false, text: "نسخة تجربة: الرسالة ما اتبعتتش للعميل." });
      return;
    }
    setBusy(true);
    setInfo(null);
    try {
      const res = await fetch(template ? "/api/inbox/send-template" : "/api/inbox/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(template ? { uid } : { uid, text: text.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setInfo({ bad: true, text: data.error || "الرسالة ما اتبعتتش." });
      else {
        if (data.message) setMsgs((m) => [...(m ?? []), data.message as Message]);
        if (!template) setText("");
        setInfo({ bad: false, text: "اتبعتت." });
        onSent();
      }
    } catch {
      setInfo({ bad: true, text: "مفيش اتصال بالإنترنت. الرسالة ما اتبعتتش." });
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col rounded-xl border border-gray-200 overflow-hidden min-h-[340px]">
      <div className="flex items-center justify-between px-3 py-2 bg-white border-b border-gray-200">
        <h3 className="text-[13px] font-bold">الشات</h3>
        <Link href={`/inbox?uid=${encodeURIComponent(uid)}`} className="text-[12px] text-gray-600 underline underline-offset-2">
          ملفات وفويس من الـ Inbox
        </Link>
      </div>
      <div ref={box} className="wa-wall flex-1 h-[260px] overflow-y-auto p-3 flex flex-col gap-1.5">
        {msgs === null && !info && <p className="text-[13px] text-gray-600 m-auto">بيفتح الشات…</p>}
        {msgs?.length === 0 && <p className="text-[13px] text-gray-600 m-auto">مفيش رسايل لسه.</p>}
        {msgs?.slice(-60).map((m) => {
          const t = m.text ?? "";
          const call = t.startsWith(CALL_NOTE_PREFIX);
          if (call || t.startsWith(NOTE_PREFIX)) {
            return (
              <p key={m.id} className="self-center text-center text-[11.5px] bg-amber-50 text-amber-900 rounded-lg px-2.5 py-1 whitespace-pre-line">
                {call ? "مكالمة: " : ""}
                {t.slice((call ? CALL_NOTE_PREFIX : NOTE_PREFIX).length).trim()} · {time(m.created_at)}
              </p>
            );
          }
          const mine = m.role !== "user";
          return (
            <div key={m.id} dir="auto" className={`max-w-[85%] rounded-xl px-3 py-1.5 text-[13px] whitespace-pre-line break-words ${mine ? "self-end bg-[#e2f7d5]" : "self-start bg-white"}`}>
              {clean(t)}
              <div dir="rtl" className="text-[10.5px] text-gray-600 mt-0.5">
                {m.role === "model" ? "البوت · " : m.sent_by_name ? `${m.sent_by_name} · ` : ""}
                {time(m.created_at)}
              </div>
            </div>
          );
        })}
      </div>
      <div className="p-2.5 bg-white border-t border-gray-200 flex flex-col gap-2">
        {open ? (
          <div className="flex gap-2 items-end">
            <textarea aria-label="اكتب رد" value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="اكتب ردك هنا" className="flex-1 min-w-0 resize-none border border-gray-300 rounded-lg px-3 py-2 text-[13.5px]" />
            <button disabled={busy || !text.trim()} onClick={() => send(false)} className="bg-[var(--navy)] text-white rounded-lg px-4 py-2.5 text-[13px] font-semibold disabled:opacity-40">
              ابعت
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <span className="text-gray-700">عدّى 24 ساعة على آخر رسالة منه، فواتساب بيسمح بالقالب بس.</span>
            <button disabled={busy} onClick={() => send(true)} className="border border-gray-300 rounded-lg px-3 py-2 font-semibold disabled:opacity-40">
              ابعت قالب المتابعة
            </button>
          </div>
        )}
        {open && (
          <button onClick={() => setText(noAnswerMessage(name))} className="self-start text-[12.5px] font-semibold text-[var(--accent-text)]">
            حط رسالة «مردش»
          </button>
        )}
        {info && (
          <p role="status" className={`text-[12.5px] font-semibold ${info.bad ? "text-[var(--danger)]" : "text-emerald-800"}`}>
            {info.text}
          </p>
        )}
      </div>
    </div>
  );
}
