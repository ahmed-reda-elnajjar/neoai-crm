import { NextResponse } from "next/server";
import { denyUnlessRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { analyzePendingConversations } from "@/lib/analyze";

export const maxDuration = 300;

// Manual run from the Insights screen (owner only).
export async function POST() {
  const denied = await denyUnlessRole(ACCESS.insights);
  if (denied) return denied;
  try {
    const result = await analyzePendingConversations();
    if (result.analyzed === 0 && result.errors.length > 0) {
      return NextResponse.json({ error: result.errors[0], ...result }, { status: 500 });
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Analysis failed." }, { status: 500 });
  }
}

// Daily scheduled run (Vercel Cron) so analysis stays current without clicking.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await analyzePendingConversations()) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Analysis failed." }, { status: 500 });
  }
}
