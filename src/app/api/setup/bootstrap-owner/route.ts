import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

// One-time setup endpoint: creates the very first account (the account owner).
// Guarded by SETUP_SECRET (set it in your env, call this once, then you can
// optionally remove the env var — the route also refuses once an owner exists).
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const { secret, name, email, password } = body ?? {};

  if (!process.env.SETUP_SECRET || secret !== process.env.SETUP_SECRET) {
    return NextResponse.json({ error: "Invalid setup secret." }, { status: 401 });
  }
  if (!name || !email || !password) {
    return NextResponse.json({ error: "name, email and password are required." }, { status: 400 });
  }

  const supabase = createServiceClient();

  const { data: count } = await supabase.rpc("crm_agents_count");
  if ((count ?? 0) > 0) {
    return NextResponse.json(
      { error: "Setup already completed — invite teammates from the Team screen instead." },
      { status: 409 },
    );
  }

  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createError || !created?.user) {
    return NextResponse.json({ error: createError?.message ?? "Could not create the user." }, { status: 400 });
  }

  const { error: registerError } = await supabase.rpc("crm_register_agent", {
    p_user_id: created.user.id,
    p_name: name,
    p_email: email,
    p_role: "owner",
  });
  if (registerError) {
    return NextResponse.json({ error: registerError.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
