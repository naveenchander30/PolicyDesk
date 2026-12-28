import { supabase } from "@/lib/supabase";
import { dayInIndia, monthRange } from "@/lib/dates";

// A request for nothing but the count gets no reason back when it fails, so this asks for one row as well.
const rowsOf = (table: string) => supabase.from(table).select("id", { count: "exact" }).limit(1);

async function count(query: ReturnType<typeof rowsOf>): Promise<number> {
  const { count, error } = await query;
  if (error || count === null) throw error ?? new Error();
  return count;
}

export async function fetchDashboardStats() {
  const today = dayInIndia();
  const month = monthRange(today);

  const [overdue, pending, paidThisMonth, clients, activePolicies] = await Promise.all([
    count(rowsOf("payments").neq("status", "paid").lt("due_date", today)),
    count(rowsOf("payments").neq("status", "paid").or(`due_date.gte.${today},due_date.is.null`)),
    count(rowsOf("payments").eq("status", "paid").gte("paid_on", month.start).lt("paid_on", month.nextStart)),
    count(rowsOf("clients")),
    count(rowsOf("policies").eq("status", "active")),
  ]);

  return { overdue, pending, paidThisMonth, clients, activePolicies };
}
