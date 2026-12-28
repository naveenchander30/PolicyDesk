import { supabase } from "@/lib/supabase";
import { fetchRows } from "@/features/fetch-rows";
import { insertOnce } from "@/features/insert-once";
import { PolicyInput, PolicyWithDetails, PolicyWithPayments } from "./policy.types";

const MISSING = "This policy no longer exists.";

export function fetchPolicies(signal: AbortSignal): Promise<PolicyWithDetails[]> {
  return fetchRows(
    (from, to) =>
      supabase
        .from("policies")
        .select("*, insurance_types(name, category), clients(name)")
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    signal,
  );
}

export async function fetchPolicy(id: string, signal: AbortSignal): Promise<PolicyWithPayments> {
  const { data, error } = await supabase
    .from("policies")
    .select("*, insurance_types(name, category), clients(name), payments(*)")
    .eq("id", id)
    .order("due_date", { referencedTable: "payments", ascending: false, nullsFirst: false })
    .order("id", { referencedTable: "payments" })
    .abortSignal(signal)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error(MISSING);
  return data;
}

/** `id` belongs to the form, so that saving it twice adds one policy. */
export function createPolicy(id: string, input: PolicyInput, signal: AbortSignal): Promise<void> {
  return insertOnce("policies", { id, ...input }, signal);
}

export async function updatePolicy(id: string, input: PolicyInput, signal: AbortSignal): Promise<void> {
  const { data, error } = await supabase
    .from("policies")
    .update(input)
    .eq("id", id)
    .select("id")
    .abortSignal(signal);
  if (error) throw error;
  if (data.length === 0) throw new Error(MISSING);
}
