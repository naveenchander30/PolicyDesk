import type { SupabaseClient } from "@supabase/supabase-js";
import type { OnPart } from "@/features/policies/instalments";

// These work with the browser's client and the server's.

/** An imported policy that has no payments created for it yet, because something about it has to be settled first. */
export type WaitingPolicy = {
  id: string;
  policy_number: string | null;
  premium_amount: number | null;
  frequency: string | null;
  due_date: string | null;
  clients: { id: string; name: string };
  insurance_types: { name: string };
};

const MOST_SHOWN = 100;

export async function fetchWaitingPolicies(supabase: SupabaseClient, importId: string): Promise<{ policies: WaitingPolicy[]; total: number }> {
  const { data, count, error } = await supabase
    .from("policies")
    .select("id, policy_number, premium_amount, frequency, due_date, clients(id, name), insurance_types(name)", { count: "exact" })
    .eq("import_id", importId)
    .eq("auto_instalments", false)
    .eq("status", "active")
    .order("due_date")
    .order("id")
    .limit(MOST_SHOWN);
  if (error) throw error;
  return { policies: data as unknown as WaitingPolicy[], total: count ?? data.length };
}

/** Why nothing was created. `isLate` means that only the agent's word is missing: were these premiums paid or not? */
export function whyWaiting({ premium_amount, frequency, due_date }: WaitingPolicy, today: string): { text: string; isLate: boolean } {
  const missing = [
    !premium_amount && "the premium",
    !frequency && "how often it is paid",
    !due_date && "the due date"
  ].filter(Boolean);
  if (missing.length > 0) return { text: `Missing: ${missing.join(", ")}`, isLate: false };
  return { text: "The due date has passed", isLate: due_date! < today };
}

/** The agent says that nothing was paid since the due date, so the premiums from that day on are added as late. */
export async function addAsUnpaid(supabase: SupabaseClient, policyIds: string[], onPart: OnPart = () => {}): Promise<number> {
  let added = 0;
  // A few at a time: a monthly policy that is years behind brings many payments, and the database stops a long request.
  for (let from = 0; from < policyIds.length; from += 25) {
    const { data, error } = await supabase
      .from("policies")
      .update({ auto_instalments: true })
      .in("id", policyIds.slice(from, from + 25))
      .eq("auto_instalments", false)
      .select("id");
    if (error) throw error;
    added += data.length;
    onPart({ added: data.length, done: Math.min(from + 25, policyIds.length), total: policyIds.length });
  }
  return added;
}
