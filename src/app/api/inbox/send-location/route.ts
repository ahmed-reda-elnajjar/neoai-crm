import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { addressFor, sendWhatsApp, WaError } from "@/lib/whatsapp";
import { OFFICE } from "@/lib/office";

// Sends the office location pin to the customer (opens in their maps app).
export async function POST(request: Request) {
  const supabase = await createClient();
  const { uid } = await request.json().catch(() => ({}));
  if (!uid) return NextResponse.json({ error: "uid is required." }, { status: 400 });

  const { error: claimError } = await supabase.rpc("crm_claim_lead", { p_uid: uid });
  if (claimError) {
    const taken = claimError.message.startsWith("taken by ");
    return NextResponse.json(
      { error: taken ? claimError.message.replace("taken by ", "العميل ده بقى مع ") : claimError.message, taken },
      { status: taken ? 409 : claimError.message === "not an agent" ? 401 : 400 },
    );
  }

  let wamid: string | null = null;
  try {
    const addr = await addressFor(supabase, uid);
    wamid = await sendWhatsApp(addr, { type: "location", location: OFFICE });
  } catch (e) {
    const err = e instanceof WaError ? e : new WaError("Could not reach WhatsApp.");
    return NextResponse.json({ error: err.message }, { status: err.status });
  }

  const maps = `https://maps.google.com/?q=${OFFICE.latitude},${OFFICE.longitude}`;
  const text = `📍 ${OFFICE.name}\n${OFFICE.address}\n${maps}`;
  const { data, error } = await supabase.rpc("crm_save_sales_message", { p_uid: uid, p_text: text, p_wamid: wamid });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, message: data });
}
