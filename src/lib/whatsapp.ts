// Server-side WhatsApp Cloud API helpers for the CRM (text + attachments).
import type { SupabaseClient } from "@supabase/supabase-js";

const GRAPH = "https://graph.facebook.com/v23.0";

export const WA_ERRORS: Record<number, string> = {
  131009: "رقم العميل غلط أو ناقص كود الدولة، فالواتساب رفض الرسالة. كلّمه تليفون أو صحّح الرقم.",
  131026: "الرقم ده مش عليه واتساب.",
  131047: "عدّى أكتر من 24 ساعة من آخر رسالة من العميل، فالواتساب مش بيسمح برسالة عادية. لازم العميل يبعت الأول أو نستخدم تيمبلت.",
  131053: "الملف ده الواتساب مش قابله (نوعه أو حجمه). جرّب PDF أو صورة JPG/PNG.",
};

export class WaError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

function creds() {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) return null;
  return { token, phoneId };
}

const isPhone = (v: unknown) => typeof v === "string" && /^[1-9]\d{9,14}$/.test(v);

// Same rule as the bot: the phone number when it's a valid international number,
// otherwise WhatsApp's user id (BSUID, e.g. "EG.1234…"). Sending to the BSUID as `to`
// is what made WhatsApp reject replies with #131009.
export async function addressFor(supabase: SupabaseClient, uid: string): Promise<Record<string, string>> {
  const { data } = await supabase.rpc("crm_get_lead", { p_uid: uid });
  const lead = Array.isArray(data) ? data[0] : data;
  const phone = lead?.phone as string | null | undefined;
  if (phone && isPhone(phone)) return { to: phone };
  if (isPhone(uid)) return { to: uid };
  if (uid && !/^\d+$/.test(uid)) return { recipient: uid };
  throw new WaError(WA_ERRORS[131009], 400);
}

async function graphPost(path: string, body: BodyInit, headers: Record<string, string> = {}) {
  const c = creds()!;
  const resp = await fetch(`${GRAPH}/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${c.token}`, ...headers },
    body,
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const code = json?.error?.code as number | undefined;
    throw new WaError((code && WA_ERRORS[code]) || json?.error?.message || "WhatsApp send failed.");
  }
  return json;
}

export async function sendWhatsApp(addr: Record<string, string>, message: Record<string, unknown>) {
  const c = creds();
  if (!c) return null; // dev without WhatsApp: message is only saved
  const json = await graphPost(
    `${c.phoneId}/messages`,
    JSON.stringify({ messaging_product: "whatsapp", ...addr, ...message }),
    { "Content-Type": "application/json" },
  );
  return (json?.messages?.[0]?.id as string | undefined) ?? null;
}

export async function uploadMedia(file: File) {
  const c = creds();
  if (!c) return null;
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", file.type || "application/octet-stream");
  form.append("file", file, file.name);
  const json = await graphPost(`${c.phoneId}/media`, form);
  return json?.id as string;
}

export function waKind(mime: string): "image" | "video" | "audio" | "document" {
  if (/^image\/(jpeg|png)$/.test(mime)) return "image";
  if (/^video\/(mp4|3gpp)$/.test(mime)) return "video";
  if (/^audio\//.test(mime)) return "audio";
  return "document";
}
