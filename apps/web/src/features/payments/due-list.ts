import type { SupabaseClient } from "@supabase/supabase-js";
import type { DueRange, DueRow } from "@policydesk/shared/due-list";
import { fetchAllRows } from "@/lib/database";

/** Unpaid payments due in a week or month, and with `withOverdue` everything older. Works with the browser's client and the server's. */
export async function fetchDueList(supabase: SupabaseClient, { from, until }: DueRange, withOverdue = false): Promise<DueRow[]> {
  return fetchAllRows<DueRow>((first, last) =>
    supabase
      .rpc("due_list", { p_from: from, p_until: until, p_with_overdue: withOverdue }, { count: "exact" })
      // The same order as in the function, which a new request does not promise by itself.
      .order("due_date")
      .order("client_name")
      .order("payment_id")
      .range(first, last)
  );
}
