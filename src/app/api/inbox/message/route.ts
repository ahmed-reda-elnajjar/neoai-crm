import { NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import type { Message } from "@/lib/types";

// Deletes a message a salesperson sent by mistake (voice note, file, text…)
// from the CRM, plus its stored attachment. WhatsApp's API can't unsend a
// delivered message, so the customer's copy stays on their phone.
//
// Only "sales" messages, and only in chats the signed-in user can open.
export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const url = new URL(request.url);
  const id = Number(url.searchParams.get("id"));
  const uid = url.searchParams.get("uid");
  if (!id || !uid) return NextResponse.json({ error: "id and uid are required." }, { status: 400 });

  let text: string | null = null;

  // 1) The database function (supabase/migrations/20261207_crm_delete_sales_message.sql).
  const { data, error } = await supabase.rpc("crm_delete_sales_message", { p_id: id });
  if (!error) {
    if (data === null || data === undefined) {
      return NextResponse.json({ error: "الرسالة دي مش موجودة أو مش من رسايلك." }, { status: 404 });
    }
    text = String(data);
  } else {
    // 2) Function not installed yet: check access as the user, delete with the service key.
    const { data: msgs } = await supabase.rpc("crm_lead_messages", { p_uid: uid });
    const msg = ((msgs ?? []) as Message[]).find((m) => m.id === id);
    if (!msg || msg.role !== "sales") {
      return NextResponse.json({ error: "الرسالة دي مش موجودة أو مش من رسايلك." }, { status: 404 });
    }
    const service = createServiceClient();
    const { error: delErr } = await service.schema("wa_bot").from("messages").delete().eq("id", id);
    if (delErr) {
      return NextResponse.json(
        { error: "المسح محتاج تشغيل ملف crm_delete_sales_message.sql في Supabase مرة واحدة." },
        { status: 500 },
      );
    }
    text = msg.text ?? "";
  }

  // Remove the uploaded file (voice note / image / document), if any.
  const file = text.match(/\[file:([^\]]+)\]/);
  if (file) {
    await createServiceClient().storage.from("crm-attachments").remove([file[1]]).catch(() => null);
  }
  return NextResponse.json({ ok: true });
}
