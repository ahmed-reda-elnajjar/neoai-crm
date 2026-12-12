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

  const { error } = await createServiceClient()
    .schema("wa_bot")
    .from("agents")
    .update({ role })
    .eq("user_id", userId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true });
}
