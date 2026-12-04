import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { addressFor, sendWhatsApp, uploadMedia, waKind, WaError } from "@/lib/whatsapp";

export const maxDuration = 60;

// Vercel caps a request body at ~4.5 MB.
const MAX_BYTES = 4 * 1024 * 1024;

// Sends an attachment (image, PDF, Word, Excel, video…) to the customer on WhatsApp,
// then stores it in the chat. The media id rides in the text as [media:ID] so the
// inbox can show / open it later.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const uid = String(form?.get("uid") ?? "");
  const caption = String(form?.get("caption") ?? "").slice(0, 1000);
  const file = form?.get("file");
  if (!uid || !(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "اختار ملف الأول." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "الملف أكبر من 4 ميجا. ابعته أصغر أو كـ PDF مضغوط." }, { status: 413 });
  }

  const { error: claimError } = await supabase.rpc("crm_claim_lead", { p_uid: uid });
  if (claimError) {
    const taken = claimError.message.startsWith("taken by ");
    return NextResponse.json(
      { error: taken ? claimError.message.replace("taken by ", "العميل ده بقى مع ") : claimError.message, taken },
      { status: taken ? 409 : 400 },
    );
  }

  const kind = waKind(file.type);
  let wamid: string | null = null;
  let mediaId: string | null = null;
  try {
    const [addr, id] = await Promise.all([addressFor(supabase, uid), uploadMedia(file)]);
    mediaId = id;
    if (mediaId) {
      const payload: Record<string, unknown> = { id: mediaId };
      if (caption && kind !== "audio") payload.caption = caption;
      if (kind === "document") payload.filename = file.name;
      wamid = await sendWhatsApp(addr, { type: kind, [kind]: payload });
    }
  } catch (e) {
    const err = e instanceof WaError ? e : new WaError("Could not reach WhatsApp.");
    return NextResponse.json({ error: err.message }, { status: err.status });
  }

  const icon = kind === "image" ? "🖼" : kind === "video" ? "🎬" : kind === "audio" ? "🎤" : "📎";
  const text = `${icon} ${file.name}${caption ? `\n${caption}` : ""}${mediaId ? `\n[media:${mediaId}]` : ""}`;
  const { data, error } = await supabase.rpc("crm_save_sales_message", { p_uid: uid, p_text: text, p_wamid: wamid });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, message: data });
}
