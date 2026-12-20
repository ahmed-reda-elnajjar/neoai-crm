import { NextResponse } from "next/server";
import { denyUnlessOwner } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { partnerBySlug } from "@/lib/partners";
import { LOGIN_ID_RE, MIN_PASSWORD, loginIdToEmail } from "@/lib/loginId";

// Owner: logins for partner companies. A partner login opens only /portal (its own numbers);
// it has no wa_bot.agents row, so the CRM's data functions return nothing to it.
export async function POST(request: Request) {
  const denied = await denyUnlessOwner();
  if (denied) return denied;
  const body = await request.json().catch(() => ({}));
  const action = String(body.action ?? "");
  const service = createServiceClient();
  const db = service.schema("wa_bot");

  if (action === "create") {
    const slug = String(body.slug ?? "");
    const name = String(body.name ?? "").trim();
    const loginId = String(body.loginId ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    if (!partnerBySlug(slug)) return NextResponse.json({ error: "Unknown partner." }, { status: 400 });
    if (!name || !loginId || !password) return NextResponse.json({ error: "Name, ID and password are required." }, { status: 400 });
    if (!loginId.includes("@") && !LOGIN_ID_RE.test(loginId)) {
      return NextResponse.json({ error: "ID must be 3–30 English letters/numbers, no spaces." }, { status: 400 });
    }
    if (password.length < MIN_PASSWORD) {
      return NextResponse.json({ error: `Password must be at least ${MIN_PASSWORD} characters.` }, { status: 400 });
    }
    const email = loginIdToEmail(loginId);
    const { data: created, error } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name, partner: slug },
    });
    if (error || !created?.user) {
      const msg = error?.message ?? "Could not create the login.";
      return NextResponse.json({ error: /already/i.test(msg) ? "This ID is already taken — pick another one." : msg }, { status: 400 });
    }
    const { error: insErr } = await db.from("partner_users").insert({ user_id: created.user.id, partner_slug: slug, name, email });
    if (insErr) {
      await service.auth.admin.deleteUser(created.user.id);
      return NextResponse.json({ error: insErr.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  const userId = String(body.userId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  // Only ever touch accounts that are partner logins (never a staff account).
  const { data: pu } = await db.from("partner_users").select("user_id").eq("user_id", userId).maybeSingle();
  if (!pu) return NextResponse.json({ error: "Partner login not found." }, { status: 404 });

  if (action === "password") {
    const password = String(body.password ?? "");
    if (password.length < MIN_PASSWORD) {
      return NextResponse.json({ error: `Password must be at least ${MIN_PASSWORD} characters.` }, { status: 400 });
    }
    const { error } = await service.auth.admin.updateUserById(userId, { password });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  if (action === "delete") {
    const { error } = await service.auth.admin.deleteUser(userId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Bad request." }, { status: 400 });
}
