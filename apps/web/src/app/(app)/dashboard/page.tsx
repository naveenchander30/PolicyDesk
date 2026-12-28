import { Suspense } from "react";
import { DashboardWidgets } from "@/features/dashboard/dashboard-widgets";
import { getDashboardStats } from "@/features/dashboard/dashboard-queries.server";
import { ReminderCard } from "@/features/reminders/reminder-card";

export default async function DashboardPage() {
  const stats = await getDashboardStats();

  return (
    <div>
      <div className="dashboard-header">
        <h1>Dashboard</h1>
        <p>Real-time agency metrics and payment actions.</p>
      </div>
      <DashboardWidgets stats={stats} />
      <Suspense fallback={null}>
        <ReminderCard />
      </Suspense>
    </div>
  );
}
