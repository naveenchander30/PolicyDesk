import { supabase } from "@/lib/supabase";
import { fetchRows } from "@/features/fetch-rows";
import { insertOnce } from "@/features/insert-once";
import { Client, ClientInput, ClientWithPolicies } from "./client.types";

const MISSING = "This client no longer exists.";

export function fetchClients(signal: AbortSignal): Promise<Client[]> {
  return fetchRows(
    (from, to) =>
      supabase.from("clients").select("*").order("created_at", { ascending: false }).order("id").range(from, to),
    signal,
  );
}

export async function fetchClient(id: string, signal: AbortSignal): Promise<ClientWithPolicies> {
  const { data, error } = await supabase
    .from("clients")
    .select("*, policies(*, insurance_types(name), payments(status, amount_due, amount_paid))")
    .eq("id", id)
    .order("created_at", { referencedTable: "policies", ascending: false })
    .abortSignal(signal)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error(MISSING);
  return data;
}

/** `id` belongs to the form, so that saving it twice adds one client. */
export function createClient(id: string, input: ClientInput, signal: AbortSignal): Promise<void> {
  return insertOnce("clients", { id, ...input }, signal);
}

export async function updateClient(id: string, input: ClientInput, signal: AbortSignal): Promise<void> {
  const { data, error } = await supabase
    .from("clients")
    .update(input)
    .eq("id", id)
    .select("id")
    .abortSignal(signal);
  if (error) throw error;
  if (data.length === 0) throw new Error(MISSING);
}
