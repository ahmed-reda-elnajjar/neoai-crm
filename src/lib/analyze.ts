import Anthropic from "@anthropic-ai/sdk";
import { createServiceClient } from "@/lib/supabase/server";

type Row = { role: string; text: string };

const SYSTEM =
  "You analyze a WhatsApp sales conversation for NeoAI, an Egyptian company selling AI courses " +
  "(e.g. AI Intensive, AI Master Lab, the kids course Neo Gen Alpha Innovation Lab, university/graduate tracks). " +
  "Lines are prefixed Customer / Bot / Agent. Lines starting with '__call__' are notes that a sales agent phoned the customer. " +
  "Decide whether the customer converted (paid/enrolled) based only on the transcript. " +
  "Respond with ONLY a JSON object with these keys: " +
  `{"converted": boolean, "loss_reason": string|null, "win_reason": string|null, "summary": string, "confidence": "low"|"medium"|"high", ` +
  `"course_interest": string|null, "sales_brief": string, "next_action": string, "suggested_stage": "new"|"contacted"|"interested"|"negotiating"|"confirmed"}. ` +
  "loss_reason: short English category (e.g. 'price objection', 'no response', 'wrong track', 'timing/schedule conflict', 'trust/credibility concern', 'compared to competitor', 'still deciding'), only when converted is false. " +
  "win_reason: short English category, only when converted is true. summary: one or two English sentences. " +
  "course_interest: in Egyptian Arabic, which course/track the customer is asking about (null if not mentioned). " +
  "sales_brief: in Egyptian Arabic, 1-3 short lines a salesperson must know before contacting this customer: what they want, key details they gave (age of child, schedule, budget, number of people, location, questions still unanswered, objections). " +
  "next_action: in Egyptian Arabic, one concrete next step for the salesperson. " +
  "suggested_stage: new = only greetings/no real interest yet; contacted = sales/bot engaged and customer replied; interested = asked about a specific course, price or dates; negotiating = discussing price/payment/booking; confirmed = paid or enrolled.";

async function analyzeOne(anthropic: Anthropic, service: ReturnType<typeof createServiceClient>, uid: string) {
  const { data: rows } = await service.rpc("crm_service_lead_messages", { p_uid: uid, p_limit: 400 });
  if (!rows || rows.length < 2) return null;

  const transcript = (rows as Row[])
    .map((m) => `${m.role === "user" ? "Customer" : m.role === "sales" ? "Agent" : "Bot"}: ${m.text ?? "[voice/media]"}`)
    .join("\n");

  const response = await anthropic.messages.create({
    model: "claude-sonnet-5",
    max_tokens: 900,
    system: SYSTEM,
    messages: [{ role: "user", content: transcript.slice(-20000) }],
  });
  const textBlock = response.content.find((b) => b.type === "text");
  const raw = textBlock && "text" in textBlock ? textBlock.text : "{}";
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  const p = JSON.parse(jsonMatch ? jsonMatch[0] : raw);

  const { error } = await service.rpc("crm_save_analysis_v2", {
    p_uid: uid,
    p_converted: !!p.converted,
    p_loss_reason: p.loss_reason ?? null,
    p_win_reason: p.win_reason ?? null,
    p_summary: p.summary ?? null,
    p_confidence: p.confidence ?? "medium",
    p_message_count: rows.length,
    p_course_interest: p.course_interest ?? null,
    p_sales_brief: p.sales_brief ?? null,
    p_next_action: p.next_action ?? null,
    p_suggested_stage: p.suggested_stage ?? null,
  });
  if (error) throw new Error(error.message);
  return true;
}

// Analyzes every conversation that is new or has grown since its last pass.
// Runs a few in parallel so a full pass fits comfortably in one function call.
export async function analyzePendingConversations(limit = 500) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not configured.");

  const service = createServiceClient();
  const { data: leads, error } = await service.rpc("crm_leads_needing_analysis", { p_limit: limit });
  if (error) throw new Error(error.message);
  const queue = ((leads ?? []) as { uid: string }[]).map((l) => l.uid);

  const anthropic = new Anthropic({ apiKey });
  let analyzed = 0;
  const errors: string[] = [];

  async function worker() {
    while (queue.length) {
      const uid = queue.shift()!;
      try {
        if (await analyzeOne(anthropic, service, uid)) analyzed++;
      } catch (e) {
        errors.push(`${uid}: ${e instanceof Error ? e.message : "analysis failed"}`);
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  return { analyzed, pending: (leads ?? []).length, errors };
}
