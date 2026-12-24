"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Message } from "@/lib/types";
import { CALL_NOTE_PREFIX, NOTE_PREFIX } from "@/lib/activity";
import { noAnswerMessage } from "@/lib/today";

// The customer's conversation inside "شغلي النهارده", so nobody has to open the inbox to reply.

const time = (iso: string) => new Date(iso).toLocaleString("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" });
const clean = (t: string) => t.replace(/\[file:[^\]]+\]/g, "📎 ملف").trim() || "📎 ملف";

// Everything that isn't real talk becomes one small grey line: calls, comments, the website
// form and the automatic confirmation.
function smallLine(m: Message): string | null {
  const t = m.text ?? "";
  const oneLine = (x: string) => x.replace(/\s*\n\s*/g, " ").trim();
  if (t.startsWith(CALL_NOTE_PREFIX)) return `مكالمة: ${oneLine(t.slice(CALL_NOTE_PREFIX.length))}`;
  if (t.startsWith(NOTE_PREFIX)) return oneLine(t.slice(NOTE_PREFIX.length));
  if (t.startsWith("[طلب تسجيل من الموقع]")) {
    const get = (k: string) => new RegExp(`${k}: ([^\\n]+)`).exec(t)?.[1]?.trim();
    const attend = get("الحضور");
    return ["سجّل من الموقع", get("الكورس"), attend === "On-site" ? "حضوري" : attend === "Online" ? "أونلاين" : attend].filter(Boolean).join(" · ");
  }
  if (m.role === "model" && t.startsWith("NeoAI | تأكيد طلب التسجيل")) return "البوت بعتله تأكيد التسجيل";
  return null;
}

export function TodayChat({ uid, name, canSend, focus, onSent }: { uid: string; name: string; canSend: boolean; focus: boolean; onSent: () => void }) {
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
  }, [uid]);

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
    <>
      <div ref={box} className="wa-wall flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-1.5">
        {msgs === null && !info && <p className="text-[13px] text-gray-600 m-auto">بيفتح الشات…</p>}
        {msgs?.length === 0 && <p className="text-[13px] text-gray-600 m-auto">مفيش رسايل لسه.</p>}
        {msgs?.slice(-60).map((m) => {
          const small = smallLine(m);
          if (small) {
            return (
              <p key={m.id} className="self-center max-w-[92%] text-center text-[11px] leading-relaxed text-gray-600">
                <bdi>{small}</bdi> · <bdi>{time(m.created_at)}</bdi>
              </p>
            );
          }
          const t = clean(m.text ?? "");
          return (
            <div
              key={m.id}
              dir={/[\u0600-\u06FF]/.test(t) ? "rtl" : "ltr"}
              className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-[13.5px] whitespace-pre-line break-words ${m.role !== "user" ? "self-end bg-[#e2f7d5]" : "self-start bg-white"}`}
            >
              {t}
              <div dir="rtl" className="text-[10.5px] text-gray-600 mt-0.5">
                {m.role === "model" ? (
                  "البوت · "
                ) : m.sent_by_name ? (
                  <>
                    <bdi>{m.sent_by_name}</bdi>
                    {" · "}
                  </>
                ) : (
                  ""
                )}
                <bdi>{time(m.created_at)}</bdi>
              </div>
            </div>
          );
        })}
      </div>
      <div className="shrink-0 p-2.5 bg-white border-t border-gray-200 flex flex-col gap-1.5">
        {open ? (
          <div className="flex gap-2 items-end">
            <textarea
              aria-label="اكتب رد"
              autoFocus={focus}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                e.preventDefault();
                if (!busy && text.trim()) void send(false);
              }}
              rows={Math.min(4, text.split("\n").length)}
              placeholder="اكتب رسالة"
              className="flex-1 min-w-0 resize-none rounded-2xl bg-gray-100 px-3.5 py-2.5 text-[14px] outline-none focus:ring-2 focus:ring-[var(--navy)]"
            />
            <button
              disabled={busy || !text.trim()}
              onClick={() => send(false)}
              className="bg-[var(--navy)] text-white rounded-full px-4 py-2.5 text-[13px] font-semibold disabled:opacity-40"
            >
              ابعت
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="text-gray-700">عدّى 24 ساعة على آخر رسالة منه، فواتساب بيسمح بالقالب بس.</span>
            <button disabled={busy} onClick={() => send(true)} className="shrink-0 bg-[var(--navy)] text-white rounded-full px-3.5 py-2 font-semibold disabled:opacity-40">
              ابعت القالب
            </button>
          </div>
        )}
        {open && !text && (
          <button onClick={() => setText(noAnswerMessage(name))} className="self-start text-[12px] font-semibold text-[var(--accent-text)]">
            حط رسالة «مردش»
          </button>
        )}
        {info && (
          <p role="status" className={`text-[12px] font-semibold ${info.bad ? "text-[var(--danger)]" : "text-emerald-800"}`}>
            {info.text}
          </p>
        )}
      </div>
    </>
  );
}
