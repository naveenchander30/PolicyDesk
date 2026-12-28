import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { insertOnce } from "@/lib/insert-once";
import { Client, ClientInput } from "./client.types";

/** `id` belongs to the form, so that saving it twice adds one client. */
export function createClientFromBrowser(id: string, input: ClientInput): Promise<void> {
  return insertOnce("clients", { id, ...input });
}

export async function updateClientFromBrowser(id: string, input: Partial<ClientInput>): Promise<Client> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase
    .from("clients")
    .update(input)
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return data;
}
