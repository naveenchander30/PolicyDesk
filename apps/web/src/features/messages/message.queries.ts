import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

export type Pulse = { version: string; unread: number };

export async function fetchPulse(): Promise<Pulse> {
  const { data, error } = await createBrowserSupabaseClient().rpc("message_pulse");
  if (error) throw error;
  return data as Pulse;
}

export async function markRead(conversationId: string) {
  const { error } = await createBrowserSupabaseClient()
    .from("conversations")
    .update({ unread_count: 0 })
    .eq("id", conversationId);
  if (error) throw error;
}

/** Records whose conversation this is. "null" goes back to finding the client by number. */
export async function linkClient(conversationId: string, clientId: string | null) {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase
    .from("conversations")
    .update({ client_id: clientId })
    .eq("id", conversationId)
    .select("contact_user_id")
    .single();
  if (error) throw error;

  // Someone who hides their number may have said "stop" before anybody knew
  // which client it was.
  if (clientId && data.contact_user_id) {
    const permissions = await supabase
      .from("message_permissions")
      .update({ client_id: clientId })
      .eq("contact_user_id", data.contact_user_id)
      .is("client_id", null);
    if (permissions.error) throw permissions.error;
  }
}

export async function recordPermission(clientIds: string[], allowed: boolean, source: string, note: string) {
  const { error } = await createBrowserSupabaseClient()
    .from("message_permissions")
    .insert(clientIds.map((client_id) => ({ client_id, allowed, source, note: note.trim() || null })));
  if (error) throw error;
}

/** True when the client asked not to be messaged. */
export async function hasStopped(clientId: string): Promise<boolean> {
  const { data, error } = await createBrowserSupabaseClient()
    .from("client_permissions")
    .select("allowed")
    .eq("client_id", clientId)
    .maybeSingle();
  if (error) throw error;
  return data?.allowed === false;
}
