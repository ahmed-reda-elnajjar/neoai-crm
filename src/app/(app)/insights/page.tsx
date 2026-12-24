import { redirect } from "next/navigation";

// The AI Insights screen was removed; old links land on the dashboard.
export default function InsightsPage() {
  redirect("/dashboard");
}
