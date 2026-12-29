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
    .select(
      // Families and clients are linked twice, by the members and by the contact.
      "*, policies(*, insurance_types(name, category), payments(*)), " +
        "families!clients_family_id_fkey(name, contact_client_id, clients!clients_family_id_fkey(id, name))",
    )
    .eq("id", id)
    .order("created_at", { referencedTable: "policies", ascending: false })
    .abortSignal(signal)
    .maybeSingle<ClientWithPolicies>();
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
