import type { SupabaseClient } from "@supabase/supabase-js";

export type FoundClient = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  /** Only the policies that fit the search themselves. */
  policies: { id: string; policy_number: string | null; vehicle_number: string | null; insurance_type: string }[];
};

/**
 * Looks through names, phone numbers, email addresses, policy numbers and vehicle numbers. Spaces, signs and
 * capital letters do not matter. `total` can be more than what is returned. Works with the browser's client and the server's.
 */
export async function searchClients(supabase: SupabaseClient, query: string, limit = 20): Promise<{ clients: FoundClient[]; total: number }> {
  const { data, error } = await supabase.rpc("search_clients", { p_query: query, p_limit: limit });
  if (error) throw error;
  const rows = data as (FoundClient & { total: number })[];
  return { clients: rows.map(({ id, name, phone, email, policies }) => ({ id, name, phone, email, policies })), total: rows[0]?.total ?? 0 };
}
