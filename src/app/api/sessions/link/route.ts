import { NextResponse } from "next/server";
import { denyUnlessRole } from "@/lib/auth";
import { COURSES } from "@/lib/sessions";
import { createClient } from "@/lib/supabase/server";
import { ACCESS } from "@/lib/types";

// Save (or clear, with an empty url) a session's material or feedback link.
export async function PATCH(request: Request) {
  const denied = await denyUnlessRole(ACCESS.sessionLinks);
  if (denied) return denied;

  const { courseId, n, kind, url } = await request.json().catch(() => ({}));
  const known = COURSES.find((c) => c.id === courseId)?.sessions.some((s) => s.n === n);
  if (!known || (kind !== "material" && kind !== "feedback") || typeof url !== "string") {
    return NextResponse.json({ error: "بيانات ناقصة" }, { status: 400 });
  }

  let clean = url.trim();
  if (clean) {
    if (!/^[a-z][a-z\d+.-]*:/i.test(clean)) clean = `https://${clean}`;
    const parsed = URL.canParse(clean) ? new URL(clean) : null;
    if (!parsed || !["http:", "https:"].includes(parsed.protocol) || !parsed.hostname.includes(".") || clean.length > 2000) {
      return NextResponse.json({ error: "اللينك مش صحيح" }, { status: 400 });
    }
    clean = parsed.href;
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("crm_set_session_link", { p_course_id: courseId, p_session_n: n, p_kind: kind, p_url: clean });
  if (error) return NextResponse.json({ error: "اللينك ما اتحفظش، جرّب تاني" }, { status: 400 });
  return NextResponse.json({ ok: true, url: clean });
}
