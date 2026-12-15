import { redirect } from "next/navigation";

// The daily leads report now lives on the Dashboard as a calendar.
export default function DailyReportPage() {
  redirect("/dashboard#daily");
}
