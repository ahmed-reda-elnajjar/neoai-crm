import { NextResponse } from "next/server";
import { denyUnlessOwner } from "@/lib/auth";
import { createClient, createServiceClient } from "@/lib/supabase/server";

// Roles the owner can switch a teammate between. "owner" is never set or
// changed from here, so the account owners stay as they are.
const SWITCHABLE = ["agent", "sales_manager", "marketing_manager"] as const;

// Owner changes a teammate's role. Only the role changes: login ID, password,
// name and assigned customers stay the same. Permissions follow the new role
// on the teammate's next page load (every guard reads the role fresh).
export async function POST(request: Request) {
  const denied = await denyUnlessOwner();
  if (denied) return denied;

  const { userId, role } = await request.json().catch(() => ({}));
  if (!userId) return NextResponse.json({ error: "userId is required." }, { status: 400 });
  if (!SWITCHABLE.includes(role)) {
    return NextResponse.json({ error: "Pick Sales Agent, Sales Manager or Marketing Manager." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: agents } = await supabase.rpc("crm_list_agents");
  const member = (agents ?? []).find((a: { user_id: string }) => a.user_id === userId);
  if (!member) return NextResponse.json({ error: "Teammate not found." }, { status: 404 });
  if (member.role === "owner") {
    return NextResponse.json({ error: "The account owner's role can't be changed." }, { status: 400 });
  }
  if (member.role === role) return NextResponse.json({ ok: true });

  // The wa_bot schema isn't exposed to the REST API, so the change goes through
  // a Postgres function. crm_set_agent_role (see migrations) is the dedicated one;
  // until it's installed, re-register the same teammate with the new role.
  const service = createServiceClient();
  let { error } = await service.rpc("crm_set_agent_role", { p_user_id: userId, p_role: role });
  if (error) {
    ({ error } = await service.rpc("crm_register_agent", {
      p_user_id: userId,
      p_name: member.name,
      p_email: member.email,
      p_role: role,
    }));
  }

  // Confirm the role really changed before reporting success.
  const { data: after } = await supabase.rpc("crm_list_agents");
  const rows = (after ?? []).filter((a: { user_id: string }) => a.user_id === userId);
  if (rows.length === 0 || rows.some((a: { role: string }) => a.role !== role)) {
    return NextResponse.json(
      { error: error?.message ?? "Role didn't change — run the crm_set_agent_role migration in Supabase." },
      { status: 400 },
    );
  }

  return NextResponse.json({ ok: true });
}
