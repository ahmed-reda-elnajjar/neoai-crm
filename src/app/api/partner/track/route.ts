import { NextResponse } from "next/server";
import { partnerBySlug, recordPartnerContact, recordPartnerLead } from "@/lib/partners";
import { normalizePhone } from "@/lib/phone";

// Website form (neoai.us.com) -> CRM: "this phone number came from partner <ref>".
// Called by the landing page on submit when the visitor arrived with ?ref=<slug>.
// Unknown refs are ignored. Stored: the phone, the ref and the page, plus the email and the
// separate "NeoAI's other offers" choice when the page asks for them.

const ALLOWED_ORIGINS = ["https://neoai.us.com", "https://www.neoai.us.com", "https://neoai-landing-seven.vercel.app"];

function cors(origin: string | null) {
  const allow = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

export async function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: cors(request.headers.get("origin")) });
}

export async function POST(request: Request) {
  const headers = cors(request.headers.get("origin"));
  let body: { ref?: unknown; phone?: unknown; page?: unknown; email?: unknown; marketing?: unknown; marketingText?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400, headers });
  }
  const ref = String(body.ref ?? "").toLowerCase().trim();
  const phone = normalizePhone(body.phone);
  if (!/^[a-z0-9-]{2,40}$/.test(ref) || !phone) {
    return NextResponse.json({ ok: false }, { status: 400, headers });
  }
  if (!partnerBySlug(ref)) return NextResponse.json({ ok: false }, { status: 400, headers });
  try {
    const result = await recordPartnerLead(ref, phone, String(body.page ?? ""));
    const email = String(body.email ?? "").trim().toLowerCase();
    let contact: "saved" | "failed" | undefined;
    if (email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      // Only an explicit tick counts as consent.
      const marketing = body.marketing === true;
      contact = await recordPartnerContact(ref, phone, {
        email,
        marketing,
        consentText: marketing ? String(body.marketingText ?? "") : "",
        page: String(body.page ?? ""),
      }).then(() => "saved" as const, (e) => {
        console.error("[partner/track] contact not saved:", e?.message ?? e);
        return "failed" as const;
      });
    }
    return NextResponse.json({ ok: true, result, contact }, { headers });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500, headers });
  }
}
