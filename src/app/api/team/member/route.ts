import { NextResponse } from "next/server";
import { denyUnlessOwner } from "@/lib/auth";
import { createClient, createServiceClient } from "@/lib/supabase/server";

// Owner removes a sales agent: their customers go to another teammate (or back to
// unassigned), then the login is deleted. The owner account can't be removed here.
export async function DELETE(request: Request) {
  const denied = await denyUnlessOwner();
  if (denied) return denied;

  const { userId, reassignTo } = await request.json().catch(() => ({}));
  if (!userId) return NextResponse.json({ error: "userId is required." }, { status: 400 });
  if (reassignTo && reassignTo === userId) {
    return NextResponse.json({ error: "Pick a different teammate for their customers." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: agents } = await supabase.rpc("crm_list_agents");
  const member = (agents ?? []).find((a: { user_id: string }) => a.user_id === userId);
  if (!member) return NextResponse.json({ error: "Teammate not found." }, { status: 404 });
  if (member.role === "owner") {
    return NextResponse.json({ error: "The account owner can't be removed." }, { status: 400 });
  }
  if (reassignTo && !(agents ?? []).some((a: { user_id: string }) => a.user_id === reassignTo)) {
    return NextResponse.json({ error: "Teammate to receive the customers not found." }, { status: 400 });
  }

  // Their customers: hand over (or leave unassigned — the delete below clears them).
  const { data: leads } = await supabase.rpc("crm_list_leads");
  const theirs: string[] = (leads ?? [])
    .filter((l: { assigned_agent: string | null }) => l.assigned_agent === userId)
    .map((l: { uid: string }) => l.uid);
  if (theirs.length > 0) {
    const { error } = await supabase.rpc("crm_bulk_assign", { p_uids: theirs, p_agent: reassignTo || null });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }

  // Deleting the login also removes the teammate row and their course routes.
  const { error } = await createServiceClient().auth.admin.deleteUser(userId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, moved: theirs.length });
}
