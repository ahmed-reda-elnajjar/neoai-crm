import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { denyUnlessStaff } from "@/lib/auth";

// Proxies a WhatsApp media attachment (voice note, image, document, …) so the
// browser can play/view it directly. WhatsApp media URLs are short-lived and
// require a Bearer token, so we can't just store/link to them — every request
// re-resolves the download URL from Meta's Graph API, then streams the bytes
// straight through to the browser.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await denyUnlessStaff();
  if (denied) return denied;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const { id: mediaId } = await params;
  const token = process.env.WHATSAPP_TOKEN;
  if (!token) {
    return NextResponse.json({ error: "WhatsApp isn't configured." }, { status: 503 });
  }

  try {
    const metaResp = await fetch(`https://graph.facebook.com/v20.0/${mediaId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!metaResp.ok) {
      return NextResponse.json({ error: "Media not found or expired." }, { status: 404 });
    }
    const meta = await metaResp.json();
    const url = meta?.url as string | undefined;
    const mimeType = (meta?.mime_type as string | undefined) ?? "application/octet-stream";
    if (!url) {
      return NextResponse.json({ error: "Media not found or expired." }, { status: 404 });
    }

    const fileResp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!fileResp.ok || !fileResp.body) {
      return NextResponse.json({ error: "Could not download media." }, { status: 502 });
    }

    return new NextResponse(fileResp.body, {
      headers: {
        "Content-Type": mimeType,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "Could not reach WhatsApp." }, { status: 502 });
  }
}
