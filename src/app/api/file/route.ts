import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { denyUnlessStaff } from "@/lib/auth";

// Opens a CRM attachment stored in the private bucket (redirect to a short-lived link).
export async function GET(request: Request) {
  const denied = await denyUnlessStaff();
  if (denied) return denied;
  const path = new URL(request.url).searchParams.get("path");
  if (!path) return NextResponse.json({ error: "path is required." }, { status: 400 });
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from("crm-attachments").createSignedUrl(path, 60 * 10);
  if (error || !data?.signedUrl) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "private, max-age=300" } });
}
