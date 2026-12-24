"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatPhone } from "@/lib/phone";
import { BUCKETS, inAWeek, isPast, MAX_ATTEMPTS, nextTry, noAnswerMessage, OUTCOMES, timePresets, type Bucket, type Outcome, type WorkItem } from "@/lib/today";

export type TeamRow = { id: string | null; name: string; calls: number; pay: number; due: number; fresh: number; retry: number };

const TONE: Record<Bucket, string> = {
  pay: "bg-emerald-50 text-emerald-800",
  due: "bg-amber-50 text-amber-800",
  unread: "bg-sky-50 text-sky-800",
  fresh: "bg-red-50 text-red-700",
  retry: "bg-gray-100 text-gray-700",
  event: "bg-gray-100 text-gray-600",
};
const PAGE = 25;
const when = (iso: string | Date) =>
  new Date(iso).toLocaleString("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", weekday: "short", day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" });

export function TodayView({
  items,
  callsToday,
  target,
  isManager,
  selected,
  team,
  trial,
}: {
  items: WorkItem[];
  callsToday: number;
  target: number;
  isManager: boolean;
  selected: { id: string; name: string } | null;
  team: TeamRow[];
  trial: boolean;
}) {
  const router = useRouter();
  const [done, setDone] = useState<Record<string, string>>({});
  const [skipped, setSkipped] = useState<string[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [filter, setFilter] = useState<Bucket | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [toast, setToast] = useState<string | null>(null);

  const open = useMemo(() => items.filter((i) => !done[i.key]), [items, done]);
  const shown = useMemo(() => {
    const list = filter ? open.filter((i) => i.bucket === filter) : open;
    return [...list.filter((i) => !skipped.includes(i.key)), ...list.filter((i) => skipped.includes(i.key))];
  }, [open, filter, skipped]);
  const current = shown.find((i) => i.key === picked) ?? shown[0];
  const rest = shown.filter((i) => i !== current);
  const calls = callsToday + Object.keys(done).length;
  const pct = Math.min(100, Math.round((calls / target) * 100));

  function finish(item: WorkItem, message: string) {
    setDone((d) => ({ ...d, [item.key]: message }));
    setPicked(null);
    setToast(`${item.name}: ${message}`);
  }

  return (
    <div dir="rtl" className="p-5 md:p-8 flex flex-col gap-5 max-w-[1180px]">
      <div className="flex flex-wrap justify-between items-end gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--navy)]">{selected ? `شغل ${selected.name} النهارده` : isManager ? "شغل الفريق النهارده" : "شغلي النهارده"}</h1>
          <p className="text-sm text-gray-600 mt-0.5">كلّم اللي عليه الدور، دوس النتيجة، واللي بعده هيظهر لوحده.</p>
        </div>
        {isManager && (
          <select
            aria-label="اختار السيلز"
            value={selected?.id ?? ""}
            onChange={(e) => router.push(e.target.value ? `/today?agent=${e.target.value}` : "/today")}
            className="px-3 py-2.5 border border-gray-200 bg-white rounded-lg text-sm"
          >
            <option value="">كل الفريق</option>
            {team.filter((t) => t.id).map((t) => (
              <option key={t.id} value={t.id!}>
                {t.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {trial && (
        <div className="rounded-xl border border-[var(--accent-soft-border)] bg-[var(--accent-soft)] text-[var(--accent-text)] px-4 py-2.5 text-[13px] font-semibold">
          نسخة تجربة: العملاء حقيقيين، وزراير النتيجة في الصفحة دي مش بتحفظ حاجة. باقي الصفحات والشات شغالين بجد.
        </div>
      )}

      <div className="bg-white rounded-2xl p-4 flex flex-col gap-2">
        <div className="flex justify-between text-sm">
          <span className="font-semibold">المكالمات المسجلة النهارده</span>
          <span className="font-bold tabular-nums">
            {calls} من {target}
          </span>
        </div>
        <div className="h-2.5 rounded-full bg-gray-100 overflow-hidden" role="progressbar" aria-label="مكالمات النهارده" aria-valuenow={calls} aria-valuemin={0} aria-valuemax={target}>
          <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {isManager && !selected && <TeamTable team={team} target={target / Math.max(team.length - 1, 1)} />}

      <div className="flex gap-2 flex-wrap" role="group" aria-label="فلتر القايمة">
        <Chip on={!filter} onClick={() => setFilter(null)} label="الكل" n={open.length} />
        {BUCKETS.map((b) => {
          const n = open.filter((i) => i.bucket === b.key).length;
          return n ? <Chip key={b.key} on={filter === b.key} onClick={() => setFilter(b.key)} label={b.label} n={n} /> : null;
        })}
      </div>

      <div aria-live="polite" className={toast ? "rounded-xl bg-emerald-50 text-emerald-800 px-4 py-2.5 text-[13px] font-semibold" : "sr-only"}>
        {toast}
      </div>

      {current ? (
        <NextCard
          key={current.key}
          item={current}
          showAgent={isManager}
          onDone={(m) => finish(current, m)}
          onSkip={() => {
            setSkipped((s) => [...s.filter((k) => k !== current.key), current.key]);
            setPicked(null);
          }}
        />
      ) : (
        <div className="bg-white rounded-2xl p-8 text-center text-sm text-gray-600">القايمة خلصت. اعمل Refresh لو مستني عملاء جداد.</div>
      )}

      {rest.length > 0 && (
        <section className="bg-white rounded-2xl p-4">
          <h2 className="text-[15px] font-bold">اللي بعده ({rest.length})</h2>
          <ul className="mt-2 divide-y divide-gray-100">
            {rest.slice(0, limit).map((i) => (
              <li key={i.key} className="py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <div className="flex-1 min-w-[200px]">
                  <div className="text-[13.5px] font-semibold text-[var(--navy)]">{i.name}</div>
                  <div className="text-[12px] text-gray-600">
                    {[i.track, i.job, isManager ? i.agentName || "غير موزّع" : i.agentId ? null : "محدش واخده"].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <Tag bucket={i.bucket} />
                <span className="text-[12px] text-gray-600 w-[88px]">{i.attempts ? `${i.attempts} ${i.attempts === 1 ? "مكالمة" : "مكالمات"}` : "من غير مكالمات"}</span>
                <button
                  onClick={() => {
                    setPicked(i.key);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="text-[12.5px] font-semibold border border-gray-300 rounded-lg px-3 py-1.5 hover:border-[var(--navy)]"
                >
                  ابدأ بيه
                </button>
              </li>
            ))}
          </ul>
          {rest.length > limit && (
            <button onClick={() => setLimit((n) => n + PAGE)} className="mt-3 text-[13px] font-semibold text-[var(--accent-text)]">
              اعرض كمان
            </button>
          )}
        </section>
      )}

    </div>
  );
}

function Chip({ on, onClick, label, n }: { on: boolean; onClick: () => void; label: string; n: number }) {
  return (
    <button
      aria-pressed={on}
      onClick={onClick}
      className={`px-3.5 py-2 rounded-full text-[13px] font-semibold border ${on ? "bg-[var(--navy)] text-white border-[var(--navy)]" : "bg-white border-gray-200 text-gray-700"}`}
    >
      {label} <span className="tabular-nums opacity-75">{n}</span>
    </button>
  );
}

function Tag({ bucket }: { bucket: Bucket }) {
  return <span className={`text-[11.5px] font-semibold rounded-full px-2.5 py-1 ${TONE[bucket]}`}>{BUCKETS.find((b) => b.key === bucket)!.label}</span>;
}

function NextCard({ item, showAgent, onDone, onSkip }: { item: WorkItem; showAgent: boolean; onDone: (m: string) => void; onSkip: () => void }) {
  const [choice, setChoice] = useState<Outcome | null>(null);
  const [note, setNote] = useState("");
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => new Date());

  async function save(outcome: Outcome, at: Date | null, close = false) {
    if (at && isPast(at)) {
      setError("الميعاد ده عدّى. اختار ميعاد جاي.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/today/outcome", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uids: [item.uid, ...item.uids.filter((u) => u !== item.uid)], outcome, at: at?.toISOString() ?? null, close, note, stage: item.stage }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "ما اتحفظش. جرّب تاني.");
        setBusy(false);
        return;
      }
      onDone(at ? `${OUTCOMES[outcome].label}، والميعاد الجاي ${when(at)}` : OUTCOMES[outcome].label);
    } catch {
      setError("مفيش اتصال بالإنترنت. النتيجة ما اتحفظتش.");
      setBusy(false);
    }
  }

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(noAnswerMessage(item.name));
      setCopied(true);
    } catch {
      setError("المتصفح منع النسخ.");
    }
  }

  function tap(o: Outcome) {
    setError(null);
    if (o === "no_answer") {
      const next = nextTry(item.attempts, new Date());
      if (next) void save(o, next);
      else setChoice(o);
    } else setChoice(o);
  }

  const presets = timePresets(now);
  const wa = `/inbox?uid=${encodeURIComponent(item.uid)}`;
  return (
    <section className="bg-white rounded-2xl p-5 md:p-6 border-2 border-[var(--navy)] flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[22px] leading-snug font-bold text-[var(--navy)]">{item.name}</h2>
            <Tag bucket={item.bucket} />
          </div>
          <p className="text-[13.5px] text-gray-700 mt-1">
            {[item.track, item.job, item.attend === "On-site" ? "حضوري" : item.attend === "Online" ? "أونلاين" : null].filter(Boolean).join(" · ") || "مفيش بيانات من الفورم"}
          </p>
          {showAgent && <p className="text-[12.5px] text-gray-600 mt-0.5">مع: {item.agentName || "غير موزّع"}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {item.phone && (
            <a href={`tel:+${item.phone}`} className="rounded-xl bg-[var(--navy)] text-white px-4 py-2.5 text-[14px] font-semibold">
              اتصل <span dir="ltr" className="tabular-nums">{formatPhone(item.phone)}</span>
            </a>
          )}
          <Link href={wa} className="rounded-xl border border-gray-300 px-4 py-2.5 text-[14px] font-semibold">
            افتح الشات
          </Link>
          <button onClick={copyMessage} className="rounded-xl border border-gray-300 px-4 py-2.5 text-[14px] font-semibold">
            {copied ? "اتنسخت" : "انسخ رسالة مردش"}
          </button>
        </div>
      </div>

      <dl className="grid gap-x-6 gap-y-2 text-[13.5px] md:grid-cols-2">
        <Info label="آخر مكالمة">{item.lastCall ? `${item.lastCall.note || "من غير ملاحظة"} (${item.lastCall.by ? `${item.lastCall.by}، ` : ""}${when(item.lastCall.at)})` : "محدش سجّل مكالمة معاه"}</Info>
        <Info label="المحاولات">{item.attempts}</Info>
        {item.dueAt && <Info label="ميعاد المتابعة">{when(item.dueAt)}</Info>}
        {item.need && <Info label="محتاج الكورس عشان">{item.need}</Info>}
        {item.brief && <Info label="اقتراح">{item.brief}</Info>}
        <Info label="سجّل يوم">{when(item.createdAt)}</Info>
      </dl>

      {item.otherAgents.length > 0 && (
        <p className="rounded-lg bg-amber-50 text-amber-900 px-3 py-2 text-[13px] font-semibold">العميل ده متسجل مرتين، ومع {item.otherAgents.join(" و")} كمان. اتفقوا مين يكلمه.</p>
      )}

      <div className="border-t border-gray-100 pt-4 flex flex-col gap-3">
        <h3 className="text-[14px] font-bold">نتيجة المكالمة</h3>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(OUTCOMES) as Outcome[]).map((o) => (
            <button
              key={o}
              disabled={busy}
              aria-pressed={choice === o}
              onClick={() => tap(o)}
              className={`rounded-xl border px-4 py-2.5 text-[13.5px] font-semibold disabled:opacity-50 ${
                choice === o ? "bg-[var(--navy)] text-white border-[var(--navy)]" : o === "subscribed" ? "border-emerald-600 text-emerald-800" : "border-gray-300 hover:border-[var(--navy)]"
              }`}
            >
              {OUTCOMES[o].label}
            </button>
          ))}
        </div>

        <label className="text-[13px] font-semibold flex flex-col gap-1">
          ملاحظة (اختياري)
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="مثلاً: عايز راوند السبت" className="border border-gray-300 rounded-lg px-3 py-2.5 text-[14px] font-normal" />
        </label>

        {choice && OUTCOMES[choice].needsTime && (
          <div className="flex flex-col gap-2 rounded-xl bg-[var(--background)] p-3.5">
            <span className="text-[13px] font-bold">هتكلمه تاني إمتى؟</span>
            <div className="flex flex-wrap gap-2">
              {presets.map((p) => (
                <button key={p.label} disabled={busy} onClick={() => save(choice, p.at)} className="bg-white border border-gray-300 rounded-lg px-3 py-2 text-[13px] font-semibold hover:border-[var(--navy)] disabled:opacity-50">
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              <input type="datetime-local" aria-label="ميعاد تاني" value={custom} onChange={(e) => setCustom(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-[13px] bg-white" />
              <button disabled={busy || !custom} onClick={() => save(choice, new Date(custom))} className="bg-[var(--navy)] text-white rounded-lg px-3.5 py-2 text-[13px] font-semibold disabled:opacity-40">
                احفظ الميعاد
              </button>
              {OUTCOMES[choice].canClose && (
                <button disabled={busy} onClick={() => save(choice, null, true)} className="text-[13px] font-semibold text-[var(--danger)] px-2 py-2">
                  اقفله بسبب السعر
                </button>
              )}
            </div>
          </div>
        )}

        {choice && !OUTCOMES[choice].needsTime && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--background)] p-3.5 text-[13px]">
            {choice === "no_answer" ? (
              <>
                <span className="font-semibold">دي المحاولة رقم {item.attempts + 1}، والحد {MAX_ATTEMPTS}. نقفله ولا نجرب بعد أسبوع؟</span>
                <button disabled={busy} onClick={() => save("not_interested", null)} className="bg-[var(--navy)] text-white rounded-lg px-3.5 py-2 font-semibold disabled:opacity-40">
                  اقفله
                </button>
                <button disabled={busy} onClick={() => save("no_answer", inAWeek())} className="border border-gray-300 bg-white rounded-lg px-3.5 py-2 font-semibold disabled:opacity-40">
                  جرّب بعد أسبوع
                </button>
              </>
            ) : (
              <>
                <span className="font-semibold">
                  {choice === "subscribed" ? "هيتسجل كمشترك ويخرج من القايمة. الفلوس وصلت؟" : "هيتقفل ويخرج من القايمة."}
                </span>
                <button disabled={busy} onClick={() => save(choice, null)} className="bg-[var(--navy)] text-white rounded-lg px-3.5 py-2 font-semibold disabled:opacity-40">
                  {choice === "subscribed" ? "أيوه، سجّل الاشتراك" : "اقفل العميل"}
                </button>
              </>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="text-[13px] font-semibold text-[var(--danger)]">
            {error}
          </p>
        )}
        <button disabled={busy} onClick={onSkip} className="self-start text-[13px] font-semibold text-gray-600 disabled:opacity-50">
          أجّله لآخر القايمة
        </button>
      </div>
    </section>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="text-gray-600 shrink-0">{label}:</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

function TeamTable({ team, target }: { team: TeamRow[]; target: number }) {
  return (
    <section className="bg-white rounded-2xl p-4 overflow-x-auto">
      <h2 className="text-[15px] font-bold mb-2">الفريق النهارده</h2>
      <table className="w-full text-[13px] min-w-[620px]">
        <thead>
          <tr className="text-gray-600 text-right">
            {["السيلز", "مكالمات", "هيدفع", "متابعات ورسايل", "محدش كلمه", "محاولة تانية"].map((h) => (
              <th key={h} className="py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {team.map((t) => (
            <tr key={t.id ?? "none"} className="border-t border-gray-100">
              <td className="py-2.5 font-semibold text-[var(--navy)]">{t.id ? <Link href={`/today?agent=${t.id}`} className="underline underline-offset-2">{t.name}</Link> : t.name}</td>
              <td>{t.id ? `${t.calls} من ${target}` : ""}</td>
              <td>{t.pay}</td>
              <td>{t.due}</td>
              <td>{t.fresh}</td>
              <td>{t.retry}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
