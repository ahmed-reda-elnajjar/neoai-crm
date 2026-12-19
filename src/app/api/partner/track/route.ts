import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { normalizePhone } from "@/lib/phone";

// Website form (neoai.us.com) -> CRM: "this phone number came from partner <ref>".
// Called by the landing page on submit when the visitor arrived with ?ref=<slug>.
// Unknown refs are ignored. Only the phone, the ref and the page are stored.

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
  let body: { ref?: unknown; phone?: unknown; page?: unknown };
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
  try {
    const { data, error } = await createServiceClient().rpc("crm_track_partner_lead", {
      p_ref: ref,
      p_phone: phone,
      p_page: String(body.page ?? "").slice(0, 300),
    });
    if (error) return NextResponse.json({ ok: false }, { status: 500, headers });
    return NextResponse.json({ ok: data === true }, { headers });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500, headers });
  }
}
