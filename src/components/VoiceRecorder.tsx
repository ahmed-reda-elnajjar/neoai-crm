"use client";

import { useEffect, useRef, useState } from "react";

// Records a voice note in the browser and hands back an MP3 file (WhatsApp accepts
// audio/mpeg; Chrome's own recorder only makes webm, which WhatsApp rejects).
export function VoiceRecorder({ onDone, onCancel }: { onDone: (file: File) => void; onCancel: () => void }) {
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const stop = useRef<(send: boolean) => void>(() => {});
  // Keep the latest callbacks without restarting the recording on parent re-renders.
  const cb = useRef({ onDone, onCancel });
  useEffect(() => {
    cb.current = { onDone, onCancel };
  });

  useEffect(() => {
    let ctx: AudioContext | null = null;
    let stream: MediaStream | null = null;
    let proc: ScriptProcessorNode | null = null;
    const chunks: Float32Array[] = [];
    let alive = true;
    const started = Date.now();
    const tick = setInterval(() => setSecs(Math.floor((Date.now() - started) / 1000)), 250);

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        if (!alive) return stream.getTracks().forEach((t) => t.stop());
        ctx = new AudioContext();
        const src = ctx.createMediaStreamSource(stream);
        proc = ctx.createScriptProcessor(4096, 1, 1);
        proc.onaudioprocess = (e) => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
        src.connect(proc);
        proc.connect(ctx.destination);
      } catch {
        setErr("المتصفح مش سامح بالمايك. اسمح للموقع يستخدم المايكروفون وجرّب تاني.");
      }
    })();

    const cleanup = () => {
      clearInterval(tick);
      proc?.disconnect();
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close().catch(() => {});
    };

    stop.current = async (send: boolean) => {
      const rate = ctx?.sampleRate ?? 48000;
      cleanup();
      if (!send || chunks.length === 0) return cb.current.onCancel();
      const { Mp3Encoder } = await import("@breezystack/lamejs");
      const enc = new Mp3Encoder(1, rate, 64);
      const out: Uint8Array[] = [];
      for (const c of chunks) {
        const pcm = new Int16Array(c.length);
        for (let i = 0; i < c.length; i++) pcm[i] = Math.max(-1, Math.min(1, c[i])) * 0x7fff;
        const buf = enc.encodeBuffer(pcm);
        if (buf.length) out.push(new Uint8Array(buf));
      }
      const end = enc.flush();
      if (end.length) out.push(new Uint8Array(end));
      const name = `voice-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.mp3`;
      cb.current.onDone(new File(out as BlobPart[], name, { type: "audio/mpeg" }));
    };

    return () => {
      alive = false;
      cleanup();
    };
  }, []);

  const mm = String(Math.floor(secs / 60)).padStart(1, "0");
  const ss = String(secs % 60).padStart(2, "0");

  return (
    <div className="flex-1 min-w-0 h-11 md:h-[46px] flex items-center gap-3 px-4 rounded-full bg-white border border-black/[0.08]" dir="rtl">
      {err ? (
        <span className="text-[12px] text-red-600 flex-1">{err}</span>
      ) : (
        <>
          <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
          <span className="text-sm font-semibold tabular-nums text-[#111B21]" dir="ltr">
            {mm}:{ss}
          </span>
          <span className="text-[12px] text-[#667781] flex-1 truncate">بيسجّل… دوس إرسال لما تخلص</span>
        </>
      )}
      <button type="button" onClick={() => stop.current(false)} className="text-[13px] text-[#54656F] shrink-0">
        إلغاء
      </button>
      {!err && (
        <button
          type="button"
          onClick={() => stop.current(true)}
          className="h-8 px-3 rounded-full bg-[var(--accent)] text-white text-[13px] font-semibold shrink-0"
        >
          إرسال
        </button>
      )}
    </div>
  );
}
