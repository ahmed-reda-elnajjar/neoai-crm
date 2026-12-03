import { NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { LOGIN_ID_RE, MIN_PASSWORD, loginIdToEmail } from "@/lib/loginId";

// Owner adds a teammate with an ID + password they choose. The account is
// usable immediately (no invite email); the member can change the password
// later from "Change password".
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const { data: me } = await supabase.rpc("crm_whoami");
  if (!me?.[0] || me[0].role !== "owner") {
    return NextResponse.json({ error: "Only the account owner can add teammates." }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const name = String(body.name ?? "").trim();
  const loginId = String(body.loginId ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const role = ["owner", "sales_manager", "marketing_manager"].includes(body.role) ? body.role : "agent";

  if (!name || !loginId || !password) {
    return NextResponse.json({ error: "Name, ID and password are required." }, { status: 400 });
  }
  if (!loginId.includes("@") && !LOGIN_ID_RE.test(loginId)) {
    return NextResponse.json(
      { error: "ID must be 3–30 English letters/numbers (dots, dashes and underscores allowed), no spaces." },
      { status: 400 },
    );
  }
  if (password.length < MIN_PASSWORD) {
    return NextResponse.json({ error: `Password must be at least ${MIN_PASSWORD} characters.` }, { status: 400 });
  }

  const email = loginIdToEmail(loginId);
  const service = createServiceClient();

  const { data: created, error: createError } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name },
  });
  if (createError || !created?.user) {
    const msg = createError?.message ?? "Could not create the account.";
    return NextResponse.json(
      { error: /already/i.test(msg) ? "This ID is already taken — pick another one." : msg },
      { status: 400 },
    );
  }

  const { error: registerError } = await service.rpc("crm_register_agent", {
    p_user_id: created.user.id,
    p_name: name,
    p_email: email,
    p_role: role,
  });
  if (registerError) {
    await service.auth.admin.deleteUser(created.user.id);
    return NextResponse.json({ error: registerError.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
