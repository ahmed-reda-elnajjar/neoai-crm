import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { addressFor, sendWhatsApp, WaError } from "@/lib/whatsapp";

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
  try {
    const addr = await addressFor(supabase, uid);
    wamid = await sendWhatsApp(addr, { type: "text", text: { body: text } });
  } catch (e) {
    const err = e instanceof WaError ? e : new WaError("Could not reach WhatsApp.");
    return NextResponse.json({ error: err.message }, { status: err.status });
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
