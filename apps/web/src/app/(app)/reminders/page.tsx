import type { Metadata } from "next";
import { ReminderCard } from "@/features/reminders/reminder-card";
import { pageNumber } from "@/lib/page-number";

export const metadata: Metadata = { title: "Payment reminders" };

type Query = Record<"ready" | "permission" | "other", string | string[] | undefined>;

export default async function RemindersPage({ searchParams }: { searchParams: Promise<Query> }) {
  const { ready, permission, other } = await searchParams;
  return <ReminderCard ready={pageNumber(ready)} permission={pageNumber(permission)} other={pageNumber(other)} />;
}
