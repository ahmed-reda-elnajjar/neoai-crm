import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { ACCESS, STAGES, type LeadOverview, type LeadStage } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { withoutPastEvents } from "@/lib/pastEvents";
import { formatPhone, leadPhone } from "@/lib/phone";
import { dayKey, getActivity, type LeadActivity } from "@/lib/activity";
import { PipelineCard } from "@/components/PipelineCard";

// The sales follow-up board: who needs a follow-up and when, who needs
// attention, who nobody has texted or called yet, every call/text by day,
// and the pipeline split by salesperson. Agents see only their own customers
// (crm_list_leads already scopes them); managers can switch between agents.

type View = "followup" | "untouched" | "contacts" | "pipeline";
type Member = { user_id: string; name: string; role: string };
type Row = LeadOverview & { act: LeadActivity; lastContact: string | null; contacted: boolean };

const STAGE_AR: Record<LeadStage, string> = {
  new: "جديد",
  contacted: "اتكلمنا معاه",
  interested: "مهتم",
  negotiating: "بيتفاوض",
  confirmed: "اشترك ✓",
  lost: "ضاع",
};
const STAGE_TONE: Record<LeadStage, string> = {
  new: "bg-gray-100 text-gray-700",
  contacted: "bg-sky-50 text-sky-700",
  interested: "bg-violet-50 text-violet-700",
  negotiating: "bg-amber-50 text-amber-800",
  confirmed: "bg-emerald-50 text-emerald-700",
  lost: "bg-red-50 text-red-700",
};
const CLOSED: LeadStage[] = ["confirmed", "lost"];
const HOT: LeadStage[] = ["interested", "negotiating"];
const STALE_HOURS = 48;

const TZ = "Africa/Cairo";
function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("ar-EG-u-nu-latn", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
}
function fmtWhen(iso: string, today: string) {
  const k = dayKey(iso);
  const yest = dayKey(new Date(Date.now() - 86400_000));
  const tmrw = dayKey(new Date(Date.now() + 86400_000));
  const label =
    k === today
      ? "النهارده"
      : k === yest
        ? "امبارح"
        : k === tmrw
          ? "بكرة"
          : new Date(iso).toLocaleDateString("ar-EG-u-nu-latn", { timeZone: TZ, day: "numeric", month: "numeric" });
  return `${label} ${fmtTime(iso)}`;
}
function fmtDay(k: string) {
  return new Date(`${k}T12:00:00Z`).toLocaleDateString("ar-EG-u-nu-latn", {
    timeZone: TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}
function lastDays(n: number) {
  return Array.from({ length: n }, (_, i) => dayKey(new Date(Date.now() - i * 86400_000)));
}
function hoursSince(iso: string | null) {
  return iso ? (Date.now() - new Date(iso).getTime()) / 3600_000 : Infinity;
}

export default async function FollowupPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; agent?: string; q?: string; course?: string; stage?: string; day?: string }>;
}) {
  const sp = await searchParams;
  const session = await requireRole(ACCESS.followup);
  const view: View = (["followup", "untouched", "contacts", "pipeline"] as View[]).includes(sp.view as View)
    ? (sp.view as View)
    : "followup";
  const today = dayKey(new Date());
  const day = sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) ? sp.day : today;

  const supabase = await createClient();
  const [{ data: leadRows }, { data: agentRows }] = await Promise.all([
    supabase.rpc("crm_list_leads"),
    session.isManager ? supabase.rpc("crm_list_agents") : Promise.resolve({ data: [] }),
  ]);
  const allLeads: LeadOverview[] = withoutPastEvents(leadRows as LeadOverview[] | null);
  const team: Member[] = ((agentRows ?? []) as Member[]).filter((a) => a.role !== "marketing_manager");

  const activity = await getActivity(supabase, allLeads);
  const empty = (uid: string): LeadActivity => ({ uid, sales_msgs: 0, last_sales_msg_at: null, sales_days: [], calls: [] });

  const rowsAll: Row[] = allLeads.map((l) => {
    const act = activity.get(l.uid) ?? empty(l.uid);
    const lastCall = act.calls.length ? act.calls[act.calls.length - 1].at : l.last_call_at;
    const lastContact = [act.last_sales_msg_at, lastCall].filter(Boolean).sort().pop() ?? null;
    return { ...l, act, lastContact, contacted: act.sales_msgs > 0 || act.calls.length > 0 || !!l.last_call_at };
  });

  // ---- Filters (agent / course / stage / search) ----
  const agentFilter = session.isManager ? sp.agent ?? "" : "";
  const q = (sp.q ?? "").trim().toLowerCase();
  const rows = rowsAll.filter((l) => {
    if (agentFilter === "none" ? !!l.assigned_agent : agentFilter && l.assigned_agent !== agentFilter) return false;
    if (sp.course && (l.track || "") !== sp.course) return false;
    if (sp.stage && l.stage !== sp.stage) return false;
    if (q) {
      const hay = `${l.name ?? ""} ${l.phone ?? ""} ${l.contact_phone ?? ""} ${l.uid}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const courses = [...new Set(allLeads.map((l) => l.track).filter(Boolean) as string[])].sort();

  // ---- Buckets ----
  const open = rows.filter((l) => !CLOSED.includes(l.stage));
  const followups = rows
    .filter((l) => l.needs_followup)
    .sort((a, b) => (a.followup_at ?? "").localeCompare(b.followup_at ?? ""));
  const now = new Date().toISOString();
  const overdue = followups.filter((l) => !l.followup_at || (l.followup_at <= now && dayKey(l.followup_at) !== today));
  const dueToday = followups.filter((l) => l.followup_at && dayKey(l.followup_at) === today);
  const upcoming = followups.filter((l) => l.followup_at && l.followup_at > now && dayKey(l.followup_at) !== today);
  const attention = open
    .filter((l) => !l.needs_followup)
    .filter((l) => l.unread_count > 0 || (HOT.includes(l.stage) && hoursSince(l.lastContact) > STALE_HOURS))
    .sort((a, b) => (b.last_message_at ?? "").localeCompare(a.last_message_at ?? ""));
  const untouched = open
    .filter((l) => !l.contacted)
    .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));

  // ---- Calls & texts by day ----
  const calledOn = (k: string) =>
    rows.flatMap((l) => l.act.calls.filter((c) => dayKey(c.at) === k).map((c) => ({ lead: l, ...c })));
  const textedOn = (k: string) => rows.filter((l) => l.act.sales_days.includes(k));
  const last14 = lastDays(14);
  const dayCalls = calledOn(day).sort((a, b) => b.at.localeCompare(a.at));
  const dayTexts = textedOn(day);
  const callsToday = calledOn(today).length;

  // ---- Links that keep the current filters ----
  const base = { agent: agentFilter, q: sp.q ?? "", course: sp.course ?? "", stage: sp.stage ?? "", view, day: sp.day ?? "" };
  const href = (patch: Partial<typeof base>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) p.set(k, v);
    return `/followup?${p.toString()}`;
  };

  const agentName = agentFilter === "none" ? "غير موزّع" : team.find((t) => t.user_id === agentFilter)?.name;

  const TABS: { key: View; label: string; count?: number; tone: string }[] = [
    { key: "followup", label: "المتابعات والاهتمام", count: followups.length + attention.length, tone: "text-amber-700" },
    { key: "untouched", label: "محدش كلمهم", count: untouched.length, tone: "text-red-600" },
    { key: "contacts", label: "المكالمات والرسائل باليوم", tone: "text-sky-700" },
    { key: "pipeline", label: "البايب لاين", tone: "text-[var(--navy)]" },
  ];

  return (
    <div dir="rtl" className="p-5 md:p-8 flex flex-col gap-5">
      <div className="flex flex-wrap justify-between items-end gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--navy)]">متابعاتي</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {session.isManager
              ? agentName
                ? `عملاء ${agentName}: ${rows.length}`
                : `كل العملاء: ${rows.length} · اختار سيلز عشان تشوف شغله لوحده`
              : `عملاءك: ${rows.length} · مين محتاج متابعة، مين محدش كلمه، ومكالماتك بالتاريخ`}
          </p>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Stat label="متابعات متأخرة" value={overdue.length} tone="text-red-600" link={href({ view: "followup" })} />
        <Stat label="متابعات النهارده" value={dueToday.length} tone="text-amber-700" link={href({ view: "followup" })} />
        <Stat label="محتاجين اهتمام" value={attention.length} tone="text-violet-700" link={href({ view: "followup" })} />
        <Stat label="محدش كلمهم خالص" value={untouched.length} tone="text-red-600" link={href({ view: "untouched" })} />
        <Stat label="مكالمات النهارده" value={callsToday} tone="text-sky-700" link={href({ view: "contacts", day: today })} />
      </div>

      {/* Filters */}
      <form className="bg-white rounded-2xl p-3.5 flex gap-2.5 flex-wrap items-center">
        <input type="hidden" name="view" value={view} />
        {sp.day && <input type="hidden" name="day" value={sp.day} />}
        <input
          name="q"
          defaultValue={sp.q}
          placeholder="دوّر بالاسم أو الرقم…"
          className="flex-1 min-w-[200px] px-3.5 py-2.5 border border-gray-200 rounded-lg text-sm outline-none"
        />
        {session.isManager && (
          <select name="agent" defaultValue={agentFilter} className="px-3 py-2.5 border border-gray-200 rounded-lg text-sm">
            <option value="">كل السيلز</option>
            <option value="none">غير موزّع</option>
            {team.map((t) => (
              <option key={t.user_id} value={t.user_id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
        <select name="course" defaultValue={sp.course ?? ""} className="px-3 py-2.5 border border-gray-200 rounded-lg text-sm max-w-[220px]">
          <option value="">كل الكورسات</option>
          {courses.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select name="stage" defaultValue={sp.stage ?? ""} className="px-3 py-2.5 border border-gray-200 rounded-lg text-sm">
          <option value="">كل المراحل</option>
          {STAGES.map((s) => (
            <option key={s.value} value={s.value}>
              {STAGE_AR[s.value]}
            </option>
          ))}
        </select>
        <button className="bg-[var(--navy)] text-white text-sm font-semibold rounded-lg px-4 py-2.5">فلتر</button>
        {(sp.q || sp.course || sp.stage || sp.agent) && (
          <Link href={`/followup?view=${view}`} className="text-sm text-gray-500 px-2">
            مسح الفلتر
          </Link>
        )}
      </form>

      {/* Tabs */}
      <div className="flex gap-1.5 flex-wrap">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={href({ view: t.key })}
            className={`px-4 py-2 rounded-full text-[13px] font-semibold border ${
              view === t.key ? "bg-[var(--navy)] text-white border-[var(--navy)]" : "bg-white border-gray-200 text-gray-700"
            }`}
          >
            {t.label}
            {t.count !== undefined && (
              <span className={`ms-1.5 ${view === t.key ? "text-white/80" : t.tone}`}>{t.count}</span>
            )}
          </Link>
        ))}
      </div>

      {view === "followup" && (
        <div className="flex flex-col gap-5">
          <Section title="⏰ متابعات متأخرة" hint="معاد المتابعة عدّى — ابدأ بيهم" tone="text-red-600" items={overdue} today={today} showAgent={session.isManager} />
          <Section title="📅 متابعات النهارده" tone="text-amber-700" items={dueToday} today={today} showAgent={session.isManager} />
          <Section
            title="🔥 محتاجين اهتمام"
            hint={`رسايل مش مقروءة، أو عميل مهتم/بيتفاوض ومحدش كلمه من أكتر من ${STALE_HOURS} ساعة`}
            tone="text-violet-700"
            items={attention}
            today={today}
            showAgent={session.isManager}
          />
          <Section title="🗓️ متابعات جاية" tone="text-gray-700" items={upcoming} today={today} showAgent={session.isManager} />
        </div>
      )}

      {view === "untouched" && (
        <Section
          title="🚫 محدش كلمهم — لا رسالة ولا مكالمة من السيلز"
          hint="الأقدم الأول. ردود نورهان الأوتوماتيك مش محسوبة تواصل."
          tone="text-red-600"
          items={untouched}
          today={today}
          showAgent={session.isManager}
          emptyText="كل عملاءك اتكلموا 👏"
        />
      )}

      {view === "contacts" && (
        <div className="flex flex-col gap-4">
          <div className="bg-white rounded-2xl p-3.5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[13px] font-bold">اختار اليوم:</span>
              <form className="flex gap-2 items-center">
                {Object.entries({ ...base, view: "contacts", day: "" }).map(([k, v]) =>
                  v ? <input key={k} type="hidden" name={k} value={v} /> : null,
                )}
                <input type="date" name="day" defaultValue={day} max={today} className="px-3 py-2 border border-gray-200 rounded-lg text-sm" />
                <button className="bg-[var(--navy)] text-white text-[13px] font-semibold rounded-lg px-3 py-2">اعرض</button>
              </form>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {last14.map((k) => {
                const c = calledOn(k).length;
                const t = textedOn(k).length;
                return (
                  <Link
                    key={k}
                    href={href({ view: "contacts", day: k })}
                    className={`shrink-0 rounded-xl border px-3 py-2 text-center min-w-[92px] ${
                      k === day ? "border-[var(--navy)] bg-[var(--navy)] text-white" : "border-gray-200 bg-white"
                    }`}
                  >
                    <div className="text-[11px] font-semibold">{k === today ? "النهارده" : fmtDay(k).split("،")[0]}</div>
                    <div className={`text-[10.5px] ${k === day ? "text-white/70" : "text-gray-400"}`}>{k.slice(5).replace("-", "/")}</div>
                    <div className="text-[11px] mt-1">📞 {c} · 💬 {t}</div>
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4">
            <div className="text-[14px] font-bold mb-3">
              📞 مكالمات {fmtDay(day)} <span className="text-gray-400 font-normal">({dayCalls.length})</span>
            </div>
            {dayCalls.length === 0 ? (
              <div className="text-[12.5px] text-gray-400 py-3">مفيش مكالمات متسجلة في اليوم ده.</div>
            ) : (
              <div className="flex flex-col divide-y divide-gray-100">
                {dayCalls.map((c, i) => (
                  <div key={`${c.lead.uid}-${i}`} className="py-2.5 flex flex-wrap items-start gap-x-4 gap-y-1">
                    <span className="text-[12px] font-semibold text-sky-700 w-[70px]">{fmtTime(c.at)}</span>
                    <div className="flex-1 min-w-[200px]">
                      <LeadName lead={c.lead} />
                      {c.note && <div className="text-[12px] text-gray-600 whitespace-pre-line mt-0.5">{c.note}</div>}
                    </div>
                    {session.isManager && <span className="text-[11.5px] text-gray-500">{c.lead.assigned_agent_name || "غير موزّع"}</span>}
                    <StagePill stage={c.lead.stage} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl p-4">
            <div className="text-[14px] font-bold mb-3">
              💬 اتبعتلهم رسايل {fmtDay(day)} <span className="text-gray-400 font-normal">({dayTexts.length})</span>
            </div>
            {dayTexts.length === 0 ? (
              <div className="text-[12.5px] text-gray-400 py-3">محدش اتبعتله رسالة من السيلز في اليوم ده.</div>
            ) : (
              <LeadList items={dayTexts} today={today} showAgent={session.isManager} />
            )}
          </div>
        </div>
      )}

      {view === "pipeline" && (
        <div className="flex flex-col gap-5">
          {session.isManager && !agentFilter && (
            <div className="bg-white rounded-2xl p-4 overflow-x-auto">
              <div className="text-[14px] font-bold mb-3">البايب لاين لكل سيلز</div>
              <table className="w-full text-[12.5px] min-w-[760px]">
                <thead>
                  <tr className="text-gray-500 text-right">
                    <th className="py-2 font-semibold">السيلز</th>
                    <th className="font-semibold">العملاء</th>
                    {STAGES.map((s) => (
                      <th key={s.value} className="font-semibold">
                        {STAGE_AR[s.value]}
                      </th>
                    ))}
                    <th className="font-semibold">محتاج متابعة</th>
                    <th className="font-semibold">محدش كلمهم</th>
                    <th className="font-semibold">مكالمات النهارده</th>
                  </tr>
                </thead>
                <tbody>
                  {[...team.map((t) => ({ id: t.user_id, name: t.name })), { id: "none", name: "غير موزّع" }].map((a) => {
                    const mine = rows.filter((l) => (a.id === "none" ? !l.assigned_agent : l.assigned_agent === a.id));
                    if (a.id === "none" && mine.length === 0) return null;
                    return (
                      <tr key={a.id} className="border-t border-gray-100">
                        <td className="py-2.5">
                          <Link href={href({ agent: a.id, view: "pipeline" })} className="font-semibold text-[var(--navy)] underline-offset-2 hover:underline">
                            {a.name}
                          </Link>
                        </td>
                        <td className="font-bold">{mine.length}</td>
                        {STAGES.map((s) => (
                          <td key={s.value}>{mine.filter((l) => l.stage === s.value).length || "–"}</td>
                        ))}
                        <td className="text-amber-700 font-semibold">{mine.filter((l) => l.needs_followup).length || "–"}</td>
                        <td className="text-red-600 font-semibold">
                          {mine.filter((l) => !CLOSED.includes(l.stage) && !l.contacted).length || "–"}
                        </td>
                        <td className="text-sky-700">
                          {mine.reduce((n, l) => n + l.act.calls.filter((c) => dayKey(c.at) === today).length, 0) || "–"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div dir="ltr" className="flex gap-4 overflow-x-auto pb-2">
            {STAGES.map((col) => {
              const items = rows.filter((l) => l.stage === col.value);
              return (
                <div key={col.value} dir="rtl" className="bg-white rounded-2xl p-3.5 w-[250px] shrink-0 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[13px] font-bold">{STAGE_AR[col.value]}</span>
                    <span className="text-[11px] bg-[var(--background)] rounded-full px-2 py-0.5 font-semibold text-gray-600">
                      {items.length}
                    </span>
                  </div>
                  <div className="flex flex-col gap-2.5 max-h-[65vh] overflow-y-auto">
                    {items.map((lead) => (
                      <div key={lead.uid} className="flex flex-col gap-1">
                        <PipelineCard lead={lead} />
                        <div className="text-[10.5px] text-gray-400 px-1">
                          {lead.contacted
                            ? `آخر تواصل: ${lead.lastContact ? fmtWhen(lead.lastContact, today) : "—"}`
                            : "⚠️ محدش كلمه لسه"}
                        </div>
                      </div>
                    ))}
                    {items.length === 0 && <div className="text-[11px] text-gray-300 text-center py-4">مفيش</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone, link }: { label: string; value: number; tone: string; link: string }) {
  return (
    <Link href={link} className="bg-white rounded-2xl shadow-sm p-4 hover:shadow transition-shadow">
      <div className="text-xs text-gray-500">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${tone}`}>{value}</div>
    </Link>
  );
}

function StagePill({ stage }: { stage: LeadStage }) {
  return <span className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${STAGE_TONE[stage]}`}>{STAGE_AR[stage]}</span>;
}

function LeadName({ lead }: { lead: Row }) {
  const { phone } = leadPhone(lead);
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <Link href={`/inbox?uid=${encodeURIComponent(lead.uid)}`} className="text-[13px] font-semibold text-[var(--navy)] hover:underline">
        {lead.name || lead.uid}
      </Link>
      {phone && (
        <a href={`tel:${phone}`} dir="ltr" className="text-[11.5px] text-gray-500 hover:text-[var(--navy)]">
          {formatPhone(phone)}
        </a>
      )}
    </div>
  );
}

function Section({
  title,
  hint,
  tone,
  items,
  today,
  showAgent,
  emptyText = "مفيش حد هنا دلوقتي ✓",
}: {
  title: string;
  hint?: string;
  tone: string;
  items: Row[];
  today: string;
  showAgent: boolean;
  emptyText?: string;
}) {
  return (
    <div className="bg-white rounded-2xl p-4">
      <div className={`text-[14px] font-bold ${tone}`}>
        {title} <span className="text-gray-400 font-normal">({items.length})</span>
      </div>
      {hint && <div className="text-[11.5px] text-gray-400 mt-0.5">{hint}</div>}
      <div className="mt-3">
        {items.length === 0 ? (
          <div className="text-[12.5px] text-gray-400 py-2">{emptyText}</div>
        ) : (
          <LeadList items={items} today={today} showAgent={showAgent} />
        )}
      </div>
    </div>
  );
}

function LeadList({ items, today, showAgent }: { items: Row[]; today: string; showAgent: boolean }) {
  return (
    <div className="flex flex-col divide-y divide-gray-100">
      {items.map((l) => {
        const lastCall = l.act.calls.length ? l.act.calls[l.act.calls.length - 1].at : l.last_call_at;
        return (
          <div key={l.uid} className="py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <div className="flex-1 min-w-[220px]">
              <LeadName lead={l} />
              <div className="text-[11.5px] text-gray-500 mt-0.5">
                {l.track || l.course_interest || l.source || "—"}
                {showAgent && ` · ${l.assigned_agent_name || "غير موزّع"}`}
              </div>
              {(l.followup_reason || l.next_action) && (
                <div className="text-[11.5px] text-amber-800 mt-0.5">
                  {l.needs_followup && l.followup_reason ? `⚠️ ${l.followup_reason}` : ""}
                  {l.next_action ? `${l.needs_followup && l.followup_reason ? " · " : ""}👉 ${l.next_action}` : ""}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <StagePill stage={l.stage} />
              {l.needs_followup && l.followup_at && (
                <span className="rounded-full px-2 py-0.5 bg-amber-50 text-amber-800 font-semibold">⏰ {fmtWhen(l.followup_at, today)}</span>
              )}
              {l.unread_count > 0 && (
                <span className="rounded-full px-2 py-0.5 bg-emerald-50 text-emerald-700 font-semibold">{l.unread_count} مش مقروءة</span>
              )}
              <span className="rounded-full px-2 py-0.5 bg-gray-50 text-gray-600">
                📞 {l.act.calls.length || (l.last_call_at ? 1 : 0)}
                {lastCall ? ` · ${fmtWhen(lastCall, today)}` : ""}
              </span>
              <span className="rounded-full px-2 py-0.5 bg-gray-50 text-gray-600">
                💬 {l.act.sales_msgs}
                {l.act.last_sales_msg_at ? ` · ${fmtWhen(l.act.last_sales_msg_at, today)}` : ""}
              </span>
              {!l.contacted && <span className="rounded-full px-2 py-0.5 bg-red-50 text-red-600 font-semibold">محدش كلمه</span>}
            </div>
            <Link
              href={`/inbox?uid=${encodeURIComponent(l.uid)}`}
              className="text-[12px] font-semibold bg-[var(--navy)] text-white rounded-lg px-3 py-1.5"
            >
              افتح الشات
            </Link>
          </div>
        );
      })}
    </div>
  );
}
