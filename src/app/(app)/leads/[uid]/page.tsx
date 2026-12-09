import Link from "next/link";
import { formatPhone, leadPhone } from "@/lib/phone";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { StageSelector } from "@/components/StageSelector";
import type { Message } from "@/lib/types";

export default async function LeadProfilePage({ params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params;
  await requireRole(ACCESS.inbox);

  const supabase = await createClient();

  const [{ data: leadRows }, { data: messages }, { data: analysis }] = await Promise.all([
    supabase.rpc("crm_get_lead", { p_uid: uid }),
    supabase.rpc("crm_lead_messages", { p_uid: uid }),
    supabase.rpc("crm_lead_analysis", { p_uid: uid }),
  ]);

  const lead = Array.isArray(leadRows) ? leadRows[0] : leadRows;
  if (!lead?.uid) notFound();

  const roleLabel = (role: string) => (role === "user" ? "Customer" : role === "sales" ? lead.assigned_agent_name || "Sales" : "SeO");

  return (
    <div className="p-5 md:p-8 flex flex-col gap-5">
      <Link href="/leads" className="text-sm text-gray-500">
        ‹ Back to Leads
      </Link>

      <div className="flex justify-between items-center flex-wrap gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-[54px] h-[54px] rounded-full bg-gradient-to-br from-[var(--navy)] to-[var(--accent)] text-white flex items-center justify-center font-bold text-xl">
            {(lead.name || lead.phone || "?")[0]?.toUpperCase()}
          </div>
          <div>
            <div className="text-lg font-bold">{lead.name || lead.uid}</div>
            <div className="text-sm text-gray-500" dir="ltr">{leadPhone(lead).phone ? formatPhone(leadPhone(lead).phone!) : <span dir="rtl">رقم مخفي – username</span>}{leadPhone(lead).hidden && leadPhone(lead).phone ? <span dir="rtl"> ({leadPhone(lead).source === "chat" ? "كتبه في الشات" : "من الفورم"})</span> : null}</div>
          </div>
        </div>
        <Link href="/inbox" className="bg-[var(--navy)] text-white text-[13px] font-semibold rounded-lg px-4 py-2.5">
          Open in Sales Inbox
        </Link>
      </div>

      <div className="bg-white rounded-2xl p-5">
        <div className="text-[13px] font-bold mb-2.5">Sales stage</div>
        <StageSelector uid={lead.uid} currentStage={lead.stage} />
      </div>

      <div className="grid md:grid-cols-[320px_1fr] gap-4">
        <div className="flex flex-col gap-4">
          <div className="bg-white rounded-2xl p-4">
            <div className="text-[13px] font-bold mb-3">Lead details</div>
            <dl className="flex flex-col gap-2.5 text-[13px]">
              <div className="flex justify-between">
                <dt className="text-gray-500">Source</dt>
                <dd className="font-semibold">{lead.source || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Interested in</dt>
                <dd className="font-semibold">{lead.track || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">First contact</dt>
                <dd className="font-semibold">{new Date(lead.created_at).toLocaleDateString()}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Last message</dt>
                <dd className="font-semibold">
                  {lead.last_message_at ? new Date(lead.last_message_at).toLocaleString() : "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Assigned agent</dt>
                <dd className="font-semibold text-right">
                  {lead.assigned_agent_name || "Unassigned"}
                  {lead.transferred_from_name && (
                    <span className="block text-[12px] text-[#5B3FA8]">
                      ↪ from {lead.transferred_from_name}
                      {lead.transferred_by_name && lead.transferred_by_name !== lead.transferred_from_name ? ` (by ${lead.transferred_by_name})` : ""}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </div>

          <div className="bg-white rounded-2xl p-4">
            <div className="text-[13px] font-bold mb-2.5">Team notes</div>
            <p className="text-[13px] text-gray-600 whitespace-pre-wrap">
              {lead.notes || "No notes yet."}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4">
          <div className="text-[13px] font-bold mb-3">Conversation history</div>
          <div className="flex flex-col gap-3.5">
            {(messages ?? []).map((m: Message) => (
              <div key={m.id} className="flex gap-2.5">
                <div
                  className={`w-1.5 rounded ${
                    m.role === "user" ? "bg-[var(--accent)]" : m.role === "sales" ? "bg-[var(--success)]" : "bg-[#8b9dff]"
                  }`}
                />
                <div>
                  <div className="text-[11px] text-gray-500">
                    {new Date(m.created_at).toLocaleString()} · {m.role === "sales" && m.sent_by_name ? m.sent_by_name : roleLabel(m.role)}
                  </div>
                  <div className="text-[13px]">{m.text}</div>
                </div>
              </div>
            ))}
            {(messages ?? []).length === 0 && (
              <p className="text-sm text-gray-400">No messages yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
