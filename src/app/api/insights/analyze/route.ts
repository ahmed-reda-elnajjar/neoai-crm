import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { createClient, createServiceClient } from "@/lib/supabase/server";

// Reads every conversation that is new or has grown since its last analysis,
// asks Claude to classify it (converted? why? summary?), and stores the
// result in wa_bot.conversation_analysis so the Insights screen can
// aggregate loss reasons, win reasons, and suggestions across the whole book
// of business.
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "ANTHROPIC_API_KEY is not configured." }, { status: 500 });
  }

  const service = createServiceClient();
  const { data: leads, error: leadsError } = await service.rpc("crm_leads_needing_analysis", { p_limit: 25 });
  if (leadsError) {
    return NextResponse.json({ error: leadsError.message }, { status: 400 });
  }
  if (!leads || leads.length === 0) {
    return NextResponse.json({ ok: true, analyzed: 0 });
  }

  const anthropic = new Anthropic({ apiKey });
  let analyzed = 0;
  const errors: string[] = [];

  for (const lead of leads) {
    const { data: rows } = await service.rpc("crm_service_lead_messages", { p_uid: lead.uid, p_limit: 400 });
    if (!rows || rows.length < 2) continue;

    const transcript = rows
      .map((m: { role: string; text: string }) => `${m.role === "user" ? "Customer" : m.role === "sales" ? "Agent" : "Bot"}: ${m.text}`)
      .join("\n");

    try {
      const response = await anthropic.messages.create({
        model: "claude-sonnet-5",
        max_tokens: 500,
        system:
          "You analyze a WhatsApp sales conversation for a course-selling business. " +
          "Decide whether the customer converted (paid/enrolled) based only on the transcript. " +
          "Respond with ONLY a JSON object: " +
          `{"converted": boolean, "loss_reason": string|null, "win_reason": string|null, "summary": string, "confidence": "low"|"medium"|"high"}. ` +
          "loss_reason should be a short category (e.g. 'price objection', 'no response', 'wrong track', 'timing/schedule conflict', 'trust/credibility concern', 'compared to competitor'), only set when converted is false. " +
          "win_reason similarly only when converted is true (e.g. 'clear curriculum fit', 'quick response time', 'discount offered'). " +
          "summary: one or two sentences on what happened and why.",
        messages: [{ role: "user", content: transcript.slice(0, 12000) }],
      });

      const textBlock = response.content.find((b) => b.type === "text");
      const raw = textBlock && "text" in textBlock ? textBlock.text : "{}";
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw);

      const { error: saveError } = await service.rpc("crm_save_analysis", {
        p_uid: lead.uid,
        p_converted: !!parsed.converted,
        p_loss_reason: parsed.loss_reason ?? null,
        p_win_reason: parsed.win_reason ?? null,
        p_summary: parsed.summary ?? null,
        p_confidence: parsed.confidence ?? "medium",
        p_message_count: rows.length,
      });
      if (saveError) {
        errors.push(`${lead.uid}: ${saveError.message}`);
      } else {
        analyzed++;
      }
    } catch (e) {
      errors.push(`${lead.uid}: ${e instanceof Error ? e.message : "analysis failed"}`);
    }
  }

  return NextResponse.json({ ok: true, analyzed, errors });
}
