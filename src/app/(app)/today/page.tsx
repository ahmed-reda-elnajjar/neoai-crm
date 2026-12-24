import { requireRole } from "@/lib/auth";
import { ACCESS } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { loadToday } from "@/lib/todayLoad";
import { TodayView } from "@/components/TodayView";

export const maxDuration = 60;

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ agent?: string; uid?: string }> }) {
  const sp = await searchParams;
  const session = await requireRole(ACCESS.today);
  const { groups, orphans, day, dayOff } = await loadToday(await createClient(), session);

  return (
    <TodayView
      groups={groups}
      isManager={session.isManager}
      selected={session.isManager ? (groups.find((g) => g.id === sp.agent)?.id ?? null) : groups[0].id}
      openUid={sp.uid}
      orphans={orphans}
      day={day}
      dayOff={dayOff}
      trial={process.env.VERCEL_ENV === "preview"}
      canSend={process.env.VERCEL_ENV !== "preview"}
    />
  );
}
