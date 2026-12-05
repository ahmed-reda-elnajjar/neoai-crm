import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { addressFor, sendWhatsApp, WaError } from "@/lib/whatsapp";
import { OFFICE } from "@/lib/office";

export const maxDuration = 60;

const CLOSED =
  "العميل ما ردّش على الواتساب في آخر 24 ساعة، فالواتساب هيرفض الرسالة تاني. ابعت «رسالة متابعة» الأول، ولما يرد ابعتها.";

// Re-sends a message WhatsApp rejected (status "failed") and updates the same bubble.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { id } = await request.json().catch(() => ({}));
  if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });

  const { data: row, error } = await supabase.rpc("crm_get_failed_message", { p_id: Number(id) });
  if (error || !row) return NextResponse.json({ error: "الرسالة دي مش موجودة أو اتبعتت خلاص." }, { status: 404 });
  const msg = row as { id: number; uid: string; text: string };
  const text = msg.text ?? "";

  if (text.startsWith("NeoAI | تأكيد") || /\nحابين نكمل مع حضرتك/.test(text)) {
    return NextResponse.json({ error: "دي رسالة تيمبلت، ابعتها تاني من زرار «رسالة متابعة»." }, { status: 400 });
  }
  const { data: open } = await supabase.rpc("crm_window_open", { p_uid: msg.uid });
  if (!open) return NextResponse.json({ error: CLOSED, windowClosed: true }, { status: 400 });

  let payload: Record<string, unknown>;
  const lines = text.split("\n");
  const file = text.match(/\[file:([^\]]+)\]/);
  const media = text.match(/\[media:([^\]]+)\]/);
  if (file || media) {
    const icon = lines[0].slice(0, 2).trim();
    const name = lines[0].replace(/^\S+\s/, "");
    const caption = lines.slice(1).filter((l) => !/^\[(file|media):/.test(l)).join("\n").trim();
    const kind = icon.startsWith("🖼") ? "image" : icon.startsWith("🎬") ? "video" : icon.startsWith("🎤") ? "audio" : "document";
    const body: Record<string, unknown> = {};
    if (file) {
      const { data: signed } = await supabase.storage.from("crm-attachments").createSignedUrl(file[1], 60 * 60 * 24);
      if (!signed?.signedUrl) return NextResponse.json({ error: "ما قدرتش أوصل للملف، ابعته تاني من جديد." }, { status: 400 });
      body.link = signed.signedUrl;
    } else body.id = media![1];
    if (caption && kind !== "audio") body.caption = caption;
    if (kind === "document") body.filename = name;
    payload = { type: kind, [kind]: body };
  } else if (text.startsWith("📍") && text.includes("maps.google.com")) {
    payload = { type: "location", location: OFFICE };
  } else {
    payload = { type: "text", text: { body: text } };
  }

  let wamid: string | null = null;
  try {
    const addr = await addressFor(supabase, msg.uid);
    wamid = await sendWhatsApp(addr, payload);
  } catch (e) {
    const err = e instanceof WaError ? e : new WaError("Could not reach WhatsApp.");
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  const { data, error: saveErr } = await supabase.rpc("crm_mark_resent", { p_id: msg.id, p_wamid: wamid });
  if (saveErr) return NextResponse.json({ error: saveErr.message }, { status: 400 });
  return NextResponse.json({ ok: true, message: data });
}

// Deletes a message that never reached the customer.
export async function DELETE(request: Request) {
  const supabase = await createClient();
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });
  const { error } = await supabase.rpc("crm_delete_failed_message", { p_id: Number(id) });
  if (error) return NextResponse.json({ error: "ما ينفعش تمسح رسالة وصلت للعميل." }, { status: 400 });
  return NextResponse.json({ ok: true });
}
