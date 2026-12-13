import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// A sales agent takes an unassigned customer ("خده ليا" button, or pressing
// "اتصال" / the phone number). crm_claim_lead assigns the customer to the caller
// only if nobody has it yet, so two agents pressing at the same moment can't both
// get it; the loser gets 409 + the teammate's name. Once claimed, the customer
// drops out of every other agent's list (crm_list_leads only returns their own
// + unassigned).
export async function POST(_request: Request, { params }: { params: Promise<{ uid: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { uid } = await params;
  const { data, error } = await supabase.rpc("crm_claim_lead", { p_uid: uid });
  if (error) {
    const taken = error.message.startsWith("taken by ");
    return NextResponse.json(
      { error: taken ? error.message.replace("taken by ", "العميل ده بقى مع ") : error.message, taken },
      { status: taken ? 409 : 400 },
    );
  }
  return NextResponse.json({ ok: true, name: data, userId: user.id });
}
