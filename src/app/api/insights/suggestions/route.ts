import { NextResponse } from "next/server";
import { denyUnlessRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { geminiConfigured, geminiJSON } from "@/lib/gemini";

export const maxDuration = 60;

export async function POST() {
  const denied = await denyUnlessRole(ACCESS.insights);
  if (denied) return denied;

  if (!geminiConfigured()) {
    return NextResponse.json({ error: "GEMINI_API_KEY مش متضاف في إعدادات Vercel للـ CRM." }, { status: 500 });
  }

  const supabase = await createClient();
  const { data: summary } = await supabase.rpc("crm_insights_summary");
  const { data: recent } = await supabase.rpc("crm_insights_recent_summaries", { p_limit: 40 });

  if (!recent || recent.length === 0) {
    return NextResponse.json({ error: "No analyzed conversations yet — run analysis first." }, { status: 400 });
  }

  try {
    const out = await geminiJSON<{ title: string; detail: string }[] | { suggestions: { title: string; detail: string }[] }>({
      system:
        "You are a sales-ops analyst for NeoAI, an Egyptian company that sells AI courses over a WhatsApp bot + human sales team " +
        "(the team logs every phone call with a comment). Given aggregate loss-reason counts and a sample of per-conversation " +
        "summaries, write concrete, actionable suggestions to improve the bot's replies and the sales team's process " +
        "(including how they follow up by phone), so fewer customers are lost. Write in Egyptian Arabic. " +
        'Respond with ONLY a JSON array of objects: [{"title": string, "detail": string}], 4-6 items, ordered by impact.',
      prompt: JSON.stringify({ loss_reason_breakdown: summary, sample_conversations: recent }).slice(0, 15000),
      maxTokens: 1500,
    });
    const suggestions = Array.isArray(out) ? out : out?.suggestions ?? [];
    return NextResponse.json({ ok: true, suggestions });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not generate suggestions." }, { status: 500 });
  }
}
