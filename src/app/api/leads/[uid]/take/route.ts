import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// "خده ليا" on a new customer whose salesperson is late (the message every salesperson gets).
// The database gives the customer to the first one who presses; the others get 409 + the name.
export async function POST(_request: Request, { params }: { params: Promise<{ uid: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { uid } = await params;
  const { error } = await supabase.rpc("crm_take_late_lead", { p_uid: uid });
  if (error) {
    const taken = error.message.startsWith("taken by ");
    return NextResponse.json(
      { error: taken ? error.message.replace("taken by ", "العميل ده بقى مع ") : error.message, taken },
      { status: taken ? 409 : 400 },
    );
  }
  return NextResponse.json({ ok: true });
}
