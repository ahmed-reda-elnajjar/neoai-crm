import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { addressFor, sendWhatsApp, WaError } from "@/lib/whatsapp";

// Re-opens a conversation after WhatsApp's 24-hour window: only approved templates can
// reach a customer who hasn't written in the last 24 hours. Tries the follow-up template
// first, then the approved welcome template.
const FOLLOWUP = { name: "neoai_followup", lang: "ar" };
const WELCOME = { name: "neoai_nourhan_welcome", lang: "ar" };

export async function POST(request: Request) {
  const supabase = await createClient();
  const { uid } = await request.json().catch(() => ({}));
  if (!uid) return NextResponse.json({ error: "uid is required." }, { status: 400 });

  const { data: me, error: claimError } = await supabase.rpc("crm_claim_lead", { p_uid: uid });
  if (claimError) {
    const taken = claimError.message.startsWith("taken by ");
    return NextResponse.json(
      { error: taken ? claimError.message.replace("taken by ", "العميل ده بقى مع ") : claimError.message, taken },
      { status: taken ? 409 : 400 },
    );
  }
  const { data: leadRow } = await supabase.rpc("crm_get_lead", { p_uid: uid });
  const lead = Array.isArray(leadRow) ? leadRow[0] : leadRow;
  const first = String(lead?.name || "").trim().split(/\s+/)[0] || "حضرتك";
  const agent = String(me || "فريق NeoAI").trim().split(/\s+/)[0];

  let wamid: string | null = null;
  let text = "";
  try {
    const addr = await addressFor(supabase, uid);
    try {
      wamid = await sendWhatsApp(addr, {
        type: "template",
        template: {
          name: FOLLOWUP.name,
          language: { code: FOLLOWUP.lang },
          components: [{ type: "body", parameters: [{ type: "text", text: first }, { type: "text", text: agent }] }],
        },
      });
      text = `أهلاً ${first} 👋\nمع حضرتك ${agent} من فريق NeoAI.\nحابين نكمل مع حضرتك بخصوص الكورس، تحب نكمل كلامنا هنا؟`;
    } catch (e) {
      // Follow-up template not created/approved yet -> approved welcome template.
      if (!(e instanceof WaError)) throw e;
      wamid = await sendWhatsApp(addr, {
        type: "template",
        template: {
          name: WELCOME.name,
          language: { code: WELCOME.lang },
          components: [{ type: "body", parameters: [{ type: "text", text: first }] }],
        },
      });
      text = `NeoAI | تأكيد طلب التسجيل\n\nمرحباً ${first} 🌟\nمع حضرتك نورهان من فريق NeoAI.\nوصلنا طلب تسجيل حضرتك، وهكون معاك خطوة بخطوة لحد ما تبدأ الكورس.\nتحب أبعتلك تفاصيل الكورس والمواعيد؟\n\nNeoAI – تعلّم الذكاء الاصطناعي`;
    }
  } catch (e) {
    const err = e instanceof WaError ? e : new WaError("Could not reach WhatsApp.");
    return NextResponse.json({ error: err.message }, { status: err.status });
  }

  const { data, error } = await supabase.rpc("crm_save_sales_message", { p_uid: uid, p_text: text, p_wamid: wamid });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, message: data });
}
