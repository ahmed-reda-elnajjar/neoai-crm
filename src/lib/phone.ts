import type { LeadOverview } from "@/lib/types";

// WhatsApp hides the number of customers who use a WhatsApp username: the bot
// gets a BSUID (e.g. "EG.1234…") instead, and `phone` stays empty. The database
// then fills `contact_phone` from the website form (same name) or from a number
// the customer typed in the chat (wa_bot.fill_hidden_phone).

const isIntl = (v: unknown): v is string => typeof v === "string" && /^[1-9]\d{9,14}$/.test(v);

export interface LeadPhone {
  phone: string | null;
  source: "whatsapp" | "form" | "chat" | null;
  hidden: boolean; // WhatsApp didn't share the number
}

export function leadPhone(l: LeadOverview): LeadPhone {
  if (isIntl(l.phone)) return { phone: l.phone, source: "whatsapp", hidden: false };
  if (isIntl(l.uid)) return { phone: l.uid, source: "whatsapp", hidden: false };
  const src = l.contact_phone_source === "chat" ? "chat" : "form";
  if (isIntl(l.contact_phone)) return { phone: l.contact_phone, source: src, hidden: true };
  return { phone: null, source: null, hidden: true };
}

// "201018088881" → "+20 101 808 8881"; other countries → "+<digits>".
export function formatPhone(p: string) {
  if (/^201\d{9}$/.test(p)) return `+20 ${p.slice(2, 5)} ${p.slice(5, 8)} ${p.slice(8)}`;
  return `+${p}`;
}

export const SOURCE_LABEL = { form: "من الفورم", chat: "كتبه في الشات" } as const;

// Same rules as the website form: Egyptian 01XXXXXXXXX -> 201XXXXXXXXX, otherwise
// the number with its country code (+ / 00 dropped).
export function normalizePhone(raw: unknown): string | null {
  let d = String(raw ?? "").replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (/^01\d{9}$/.test(d)) d = "2" + d;
  else if (/^1\d{9}$/.test(d)) d = "20" + d;
  d = d.replace(/\D/g, "");
  if (/^2001\d{9}$/.test(d)) d = "20" + d.slice(3); // +20 01X...
  return /^[1-9]\d{9,14}$/.test(d) ? d : null;
}
