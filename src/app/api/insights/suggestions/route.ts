import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { denyUnlessRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
  const denied = await denyUnlessRole(ACCESS.insights);
  if (denied) return denied;

  const supabase = await createClient();
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "ANTHROPIC_API_KEY is not configured." }, { status: 500 });
  }

  const { data: summary } = await supabase.rpc("crm_insights_summary");
  const { data: recent } = await supabase.rpc("crm_insights_recent_summaries", { p_limit: 40 });

  if (!recent || recent.length === 0) {
    return NextResponse.json({ error: "No analyzed conversations yet — run analysis first." }, { status: 400 });
  }

  const anthropic = new Anthropic({ apiKey });
  const response = await anthropic.messages.create({
    model: "claude-sonnet-5",
    max_tokens: 700,
    system:
      "You are a sales-ops analyst for a company that sells courses over a WhatsApp bot + human sales team. " +
      "Given aggregate loss-reason counts and a sample of per-conversation summaries, write concrete, actionable " +
      "suggestions to improve the automated bot's replies and the sales team's process, so fewer customers are lost. " +
      'Respond with ONLY a JSON array of objects: [{"title": string, "detail": string}], 4-6 items, ordered by impact.',
    messages: [
      {
        role: "user",
        content: JSON.stringify({ loss_reason_breakdown: summary, sample_conversations: recent }).slice(0, 15000),
      },
    ],
  });

  const textBlock = response.content.find((b) => b.type === "text");
  const raw = textBlock && "text" in textBlock ? textBlock.text : "[]";
  const jsonMatch = raw.match(/\[[\s\S]*\]/);
  const suggestions = JSON.parse(jsonMatch ? jsonMatch[0] : "[]");

  return NextResponse.json({ ok: true, suggestions });
}
