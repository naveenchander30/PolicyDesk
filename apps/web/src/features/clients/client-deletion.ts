import type { SupabaseClient } from "@supabase/supabase-js";

/** What goes when a client is deleted. */
export type ClientContents = {
  policies: number;
  payments: number;
  unpaid: number;
  /** Rupees still to be paid, and rupees received. */
  owed: number;
  received: number;
  reminders: number;
  permissions: number;
  /** Policy documents. */
  files: number;
};

/** Null when there is no such client. */
export async function fetchClientContents(supabase: SupabaseClient, clientId: string): Promise<ClientContents | null> {
  const { data, error } = await supabase.rpc("client_contents", { p_client_id: clientId });
  if (error) throw error;
  return data;
}

/**
 * Deletes a client while everything is still as `seen`. Otherwise nothing is
 * deleted, and the answer is what there is now, to show and ask again.
 */
export async function deleteClient(
  supabase: SupabaseClient,
  clientId: string,
  seen: ClientContents
): Promise<ClientContents | null> {
  const { data, error } = await supabase.rpc("delete_client", { p_client_id: clientId, p_seen: seen });
  if (error) throw error;
  return data;
}
