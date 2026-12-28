import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllRows, fetchOne } from "@/lib/database";
import { PolicyOfClient, PolicyWithDetails, PolicyWithPayments } from "./policy.types";

export async function fetchPoliciesByClient(clientId: string): Promise<PolicyWithPayments[]> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("policies")
    .select("*, insurance_types(name), clients(id, name), payments(id, status, due_date, amount_due, amount_paid)")
    .eq("client_id", clientId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function fetchAllPolicies(): Promise<PolicyWithDetails[]> {
  const supabase = await createServerSupabaseClient();
  return fetchAllRows((from, to) =>
    supabase
      .from("policies")
      .select("*, insurance_types(name), clients(id, name)", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to)
  );
}

export async function fetchPolicy(id: string): Promise<PolicyOfClient | null> {
  const supabase = await createServerSupabaseClient();
  return fetchOne(
    supabase.from("policies").select("*, insurance_types(name), clients(id, name, phone)").eq("id", id).maybeSingle()
  );
}
