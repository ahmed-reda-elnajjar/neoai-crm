import { cache } from "react";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { homeFor, type Agent, type Role } from "@/lib/types";

// The signed-in user plus their CRM role. Anything other than an explicit
// "owner" role (including a missing agent row or a failed lookup) is treated
// as a sales agent, so access fails closed.
export const getSession = cache(async () => {
  const supabase = await createClient();
  // One round trip: the database checks the session token itself (auth.uid()).
  const { data } = await supabase.rpc("crm_whoami");
  const agent = data?.[0] as Agent | undefined;
  let email: string | undefined;
  if (!agent) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    email = user.email;
  }

  const role: Role = agent?.role ?? "agent";
  return {
    name: agent?.name ?? email ?? "Agent",
    role,
    isOwner: role === "owner",
    // Owner and sales manager see every customer and chat and can hand customers out.
    isManager: role === "owner" || role === "sales_manager",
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

// Page guard by role list (see ACCESS in types.ts).
export async function requireRole(roles: readonly Role[]) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!roles.includes(session.role)) redirect(homeFor(session.role));
  return session;
}

// Route guard by role list.
export async function denyUnlessRole(roles: readonly Role[]) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (!roles.includes(session.role)) {
    return NextResponse.json({ error: "You don't have access to this." }, { status: 403 });
  }
  return null;
}
