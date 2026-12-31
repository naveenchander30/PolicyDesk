import { type Permission, searchFilter } from "@policydesk/shared/chat";
import { askServer } from "@/lib/ask-server";
import { supabase } from "@/lib/supabase";
import type { Content, Conversation, Message } from "./message.types";

export type ConversationView = "all" | "needs-reply";

const CONVERSATION =
  "id, contact_phone, contact_name, last_message_at, last_message_text, last_message_direction, last_inbound_at, " +
  "last_inbound_to, unread_count, client_id, client_name";

export async function fetchConversations(view: ConversationView, search: string, limit: number, signal: AbortSignal) {
  // One without messages was only opened, never used.
  let query = supabase.from("conversation_overview").select(CONVERSATION).not("last_message_at", "is", null);
  if (view === "needs-reply") query = query.eq("needs_reply", true);
  const wanted = searchFilter(search);
  if (wanted) query = query.or(wanted);
  const { data, error } = await query
    .order("last_message_at", { ascending: false }).order("id").range(0, limit - 1).abortSignal(signal);
  if (error) throw error;
  return data as unknown as Conversation[];
}

/** The number that is connected. Null when there is none. */
async function fetchConnectedNumber(signal: AbortSignal): Promise<string | null> {
  const { data, error } = await supabase
    .from("channel_connections").select("external_id").eq("channel", "whatsapp").abortSignal(signal).maybeSingle();
  if (error) throw error;
  return data?.external_id ?? null;
}

export async function hasConnection(signal: AbortSignal): Promise<boolean> {
  return (await fetchConnectedNumber(signal)) !== null;
}

async function fetchConversation(id: string, signal: AbortSignal): Promise<Conversation> {
  const { data, error } = await supabase
    .from("conversation_overview").select(CONVERSATION).eq("id", id).abortSignal(signal).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("This conversation no longer exists.");
  return data as unknown as Conversation;
}

/** A conversation with its latest messages, the newest first. */
export async function fetchChat(id: string, limit: number, signal: AbortSignal) {
  const [talk, connectedNumber, { data, error }] = await Promise.all([
    fetchConversation(id, signal),
    fetchConnectedNumber(signal),
    supabase
      .from("messages")
      .select("id, direction, kind, body, status, problem, media_id, media_type, media_name, sent_at")
      .eq("conversation_id", id)
      .order("sent_at", { ascending: false })
      // WhatsApp's times have no fractions of a second.
      .order("created_at", { ascending: false })
      .range(0, limit - 1)
      .abortSignal(signal),
  ]);
  if (error) throw error;
  return { talk, connectedNumber, messages: data as Message[], mayHaveMore: data.length === limit };
}

export async function markRead(conversationId: string) {
  const { error } = await supabase.from("conversations").update({ unread_count: 0 }).eq("id", conversationId);
  if (error) throw error;
}

export type Pulse = {
  /** Changes when the list has to be loaded again. */
  version: string;
  unread: number;
  /** Changes with everything that happens in the open conversation. */
  chat: string | null;
};

export async function fetchPulse(conversationId: string | null): Promise<Pulse> {
  const { data, error } = await supabase.rpc("message_pulse", { p_conversation: conversationId });
  if (error) throw error;
  return data as Pulse;
}

/** Finds or starts the conversation with a client. */
export async function openConversation(clientId: string): Promise<string> {
  return (await askServer<{ id: string }>("/api/messages/conversations", "POST", { clientId })).id;
}

export type SendAnswer = { status: "sent" | "failed" | "unsure" | "repeated"; problem?: string };

/** The server sends an `id` only once, so asking again after a lost answer is safe. */
export function sendMessage(id: string, conversationId: string, content: Content): Promise<SendAnswer> {
  return askServer<SendAnswer>("/api/messages/send", "POST", { id, conversationId, ...content });
}

/** WhatsApp forgets files after 7 days. This has the server save them in time. */
export const saveFiles = () => askServer("/api/messages/files", "POST").catch(() => {});

export async function fetchPermission(conversationId: string, signal: AbortSignal): Promise<Permission | null> {
  const { data, error } = await supabase
    .from("conversation_permissions").select("allowed, source, note, recorded_at").eq("conversation_id", conversationId)
    .abortSignal(signal).maybeSingle<Permission>();
  if (error) throw error;
  return data;
}

export async function recordPermission(clientId: string, source: string, signal: AbortSignal) {
  const { error } = await supabase
    .from("message_permissions").insert({ client_id: clientId, allowed: true, source, note: null }).abortSignal(signal);
  if (error) throw error;
}
