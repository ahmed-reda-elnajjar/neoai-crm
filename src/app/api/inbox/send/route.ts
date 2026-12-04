import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Sends a message out over the WhatsApp Business Graph API, then stores it in
// wa_bot.messages (via the crm_save_sales_message RPC) so it shows in every
// screen that reads from the same conversation history.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const { uid, text } = await request.json().catch(() => ({}));
  if (!uid || !text) {
    return NextResponse.json({ error: "uid and text are required." }, { status: 400 });
  }

  // Check (and in "first to reply" mode, take) ownership before anything goes out,
  // so two teammates can't both answer the same customer.
  const { error: claimError } = await supabase.rpc("crm_claim_lead", { p_uid: uid });
  if (claimError) {
    const taken = claimError.message.startsWith("taken by ");
    return NextResponse.json(
      { error: taken ? claimError.message.replace("taken by ", "العميل ده بقى مع ") : claimError.message, taken },
      { status: taken ? 409 : 400 },
    );
  }

  let wamid: string | null = null;
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (token && phoneNumberId) {
    try {
      const resp = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: uid,
          type: "text",
          text: { body: text },
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        const code = json?.error?.code;
        const friendly: Record<number, string> = {
          131009: "رقم العميل غلط أو ناقص كود الدولة، فالواتساب رفض الرسالة. كلّمه تليفون أو صحّح الرقم.",
          131026: "الرقم ده مش عليه واتساب.",
          131047: "عدّى أكتر من 24 ساعة من آخر رسالة من العميل، فالواتساب مش بيسمح برسالة عادية. لازم العميل يبعت الأول أو نستخدم تيمبلت.",
        };
        return NextResponse.json(
          { error: friendly[code] ?? json?.error?.message ?? "WhatsApp send failed." },
          { status: 502 },
        );
      }
      wamid = json?.messages?.[0]?.id ?? null;
    } catch {
      return NextResponse.json({ error: "Could not reach WhatsApp." }, { status: 502 });
    }
  }
  // If WhatsApp env vars aren't configured yet, the message is still saved
  // locally (useful in development) with wamid left null.

  const { data, error } = await supabase.rpc("crm_save_sales_message", {
    p_uid: uid,
    p_text: text,
    p_wamid: wamid,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, message: data });
}
