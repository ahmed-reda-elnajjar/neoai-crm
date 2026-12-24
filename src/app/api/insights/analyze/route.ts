import { NextResponse } from "next/server";
import { analyzePendingConversations } from "@/lib/analyze";

export const maxDuration = 300;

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
