import type { SupabaseClient } from "@supabase/supabase-js";
import { instalmentsReady } from "@/features/policies/instalments-ready.server";
import { fetchAllRows } from "@/lib/database";
import type { OpenPayment } from "./next-due";

type OpenPaymentRow = OpenPayment & { policy_id: string; policies: { client_id: string } };

/** Everything that is not paid, with few columns, so that lists can be sorted by what is due. */
export async function fetchOpenPayments(supabase: SupabaseClient): Promise<OpenPaymentRow[]> {
  await instalmentsReady();
  return fetchAllRows<OpenPaymentRow>((from, to) =>
    supabase
      .from("payments")
      .select("policy_id, status, due_date, amount_due, amount_paid, policies(client_id)", { count: "exact" })
      .neq("status", "paid")
      .order("id")
      .range(from, to)
      .overrideTypes<OpenPaymentRow[], { merge: false }>()
  );
}

export function groupedBy<Row>(rows: Row[], keyOf: (row: Row) => string): Map<string, Row[]> {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const group = groups.get(keyOf(row));
    if (group) group.push(row);
    else groups.set(keyOf(row), [row]);
  }
  return groups;
}
