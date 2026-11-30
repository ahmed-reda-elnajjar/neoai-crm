import { NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";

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
    return NextResponse.json({ error: "Only the account owner can invite teammates." }, { status: 403 });
  }

  const { name, email, role } = await request.json().catch(() => ({}));
  if (!name || !email) {
    return NextResponse.json({ error: "name and email are required." }, { status: 400 });
  }

  const service = createServiceClient();

  // Supabase sends a real invite email with a set-password link.
  const { data: invited, error: inviteError } = await service.auth.admin.inviteUserByEmail(email);
  if (inviteError || !invited?.user) {
    return NextResponse.json({ error: inviteError?.message ?? "Could not send the invite." }, { status: 400 });
  }

  const { error: registerError } = await service.rpc("crm_register_agent", {
    p_user_id: invited.user.id,
    p_name: name,
    p_email: email,
    p_role: role === "owner" ? "owner" : "agent",
  });
  if (registerError) {
    return NextResponse.json({ error: registerError.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
