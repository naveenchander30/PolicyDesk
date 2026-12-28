import { createServerSupabaseClient } from "@/lib/supabase/server";
import { instalmentsReady } from "@/features/policies/instalments-ready.server";
import { fetchCount } from "@/lib/database";
import { dayInIndia, monthRange } from "@policydesk/shared/dates";

export type BookFigures = {
  overduePayments: number;
  pendingPayments: number;
  paidThisMonth: number;
  clients: number;
  activePolicies: number;
};

export async function getFigures(): Promise<BookFigures> {
  await instalmentsReady();
  const supabase = await createServerSupabaseClient();
  const today = dayInIndia();
  const month = monthRange(today);

  const rows = (table: string) => supabase.from(table).select("id", { count: "exact", head: true });

  const [overduePayments, pendingPayments, paidThisMonth, clients, activePolicies] = await Promise.all([
    fetchCount(rows("payments").neq("status", "paid").lt("due_date", today)),
    fetchCount(rows("payments").neq("status", "paid").or(`due_date.gte.${today},due_date.is.null`)),
    fetchCount(rows("payments").eq("status", "paid").gte("paid_on", month.start).lt("paid_on", month.nextStart)),
    fetchCount(rows("clients")),
    fetchCount(rows("policies").eq("status", "active"))
  ]);

  return { overduePayments, pendingPayments, paidThisMonth, clients, activePolicies };
}
