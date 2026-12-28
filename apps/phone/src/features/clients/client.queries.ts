import { supabase } from "@/lib/supabase";
import { fetchRows } from "@/features/fetch-rows";
import { Client, ClientInput, ClientWithPolicies } from "./client.types";

const MISSING = "This client no longer exists.";

export function fetchClients(): Promise<Client[]> {
  return fetchRows((from, to) =>
    supabase.from("clients").select("*").order("created_at", { ascending: false }).order("id").range(from, to),
  );
}

export async function fetchClient(id: string): Promise<ClientWithPolicies> {
  const { data, error } = await supabase
    .from("clients")
    .select("*, policies(*, insurance_types(name), payments(status, amount_due, amount_paid))")
    .eq("id", id)
    .order("created_at", { referencedTable: "policies", ascending: false })
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error(MISSING);
  return data;
}

export async function createClient(input: ClientInput): Promise<void> {
  const { error } = await supabase.from("clients").insert(input);
  if (error) throw error;
}

export async function updateClient(id: string, input: ClientInput): Promise<void> {
  const { data, error } = await supabase.from("clients").update(input).eq("id", id).select("id");
  if (error) throw error;
  if (data.length === 0) throw new Error(MISSING);
}
