import { cache } from "react";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { Agent } from "@/lib/types";

// The signed-in user plus their CRM role. Anything other than an explicit
// "owner" role (including a missing agent row or a failed lookup) is treated
// as a sales agent, so access fails closed.
export const getSession = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase.rpc("crm_whoami");
  const agent = data?.[0] as Agent | undefined;

  return {
    name: agent?.name ?? user.email ?? "Agent",
    isOwner: agent?.role === "owner",
  };
});

// For pages. Must be called in every owner-only page rather than in the layout:
// layouts don't re-render on client navigation and don't stop pages rendering.
export async function requireOwner() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.isOwner) redirect("/inbox");
}

// For route handlers: returns the error response to send, or null if allowed.
export async function denyUnlessOwner() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  if (!session.isOwner) {
    return NextResponse.json({ error: "Only the account owner can do this." }, { status: 403 });
  }
  return null;
}
