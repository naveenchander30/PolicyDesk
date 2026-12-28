import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import type { Message } from "./message.types";

export type Pulse = {
  /** Changes when the list has to be loaded again. */
  version: string;
  unread: number;
  /** Changes with everything that happens in the open conversation. */
  chat: string | null;
};

export async function fetchPulse(conversationId: string | null): Promise<Pulse> {
  const { data, error } = await createBrowserSupabaseClient().rpc("message_pulse", { p_conversation: conversationId });
  if (error) throw error;
  return data as Pulse;
}

export type MessageState = Pick<Message, "id" | "status" | "problem">;

/** What became of the latest messages. */
export async function fetchLatestStates(conversationId: string): Promise<MessageState[]> {
  const { data, error } = await createBrowserSupabaseClient()
    .from("messages")
    .select("id, status, problem")
    .eq("conversation_id", conversationId)
    .order("sent_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return data;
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
  const { error } = await createBrowserSupabaseClient()
    .from("conversations")
    .update({ client_id: clientId })
    .eq("id", conversationId);
  if (error) throw error;
}

export async function recordPermission(clientIds: string[], allowed: boolean, source: string, note: string) {
  const { error } = await createBrowserSupabaseClient()
    .from("message_permissions")
    .insert(clientIds.map((client_id) => ({ client_id, allowed, source, note: note.toWellFormed().trim() || null })));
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
