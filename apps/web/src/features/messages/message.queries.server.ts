import { fetchClient } from "@/features/clients/client.queries.server";
import { dayInIndia } from "@policydesk/shared/dates";
import { paymentState } from "@policydesk/shared/payment-status";
import { currentPayment, policyFacts } from "@policydesk/shared/rosette";
import { fetchPoliciesByClient } from "@/features/policies/policy.queries.server";
import { fetchOne } from "@/lib/database";
import type { Permission } from "@/lib/messages/message-rules";
import { byDueDate, paymentsToMention } from "@/lib/messages/own-message";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ChatClient, Conversation, Message } from "./message.types";

export type ConversationFilter = { search: string; needsReply: boolean; limit: number };

export async function fetchConversations({ search, needsReply, limit }: ConversationFilter) {
  const supabase = await createServerSupabaseClient();
  let query = supabase
    .from("conversation_overview")
    .select("*", { count: "exact" })
    // One without messages was only opened, never used.
    .not("last_message_at", "is", null);

  if (needsReply) query = query.eq("needs_reply", true);
  const wanted = searchFilter(search);
  if (wanted) query = query.or(wanted);

  const { data, count, error } = await query
    .order("last_message_at", { ascending: false })
    .order("id")
    .range(0, limit - 1);
  if (error) throw error;
  return { conversations: data as Conversation[], total: count ?? data.length };
}

/** Finds names, and numbers however they are spaced. Null when there is nothing to look for. */
export function searchFilter(search: string): string | null {
  // These characters have a meaning in a filter.
  const text = search.replace(/[%_*"\\]/g, " ").trim().slice(0, 100);
  if (!text) return null;
  const parts = [`client_name.ilike."*${text}*"`, `contact_name.ilike."*${text}*"`];
  const digits = /[^\d\s()+.-]/.test(text) ? "" : text.replace(/\D/g, "").slice(-10);
  if (digits) parts.push(`contact_phone.ilike."*${digits}*"`);
  return parts.join(",");
}

export async function fetchConversation(id: string): Promise<Conversation | null> {
  const supabase = await createServerSupabaseClient();
  return fetchOne<Conversation>(supabase.from("conversation_overview").select("*").eq("id", id).maybeSingle());
}

/** The latest messages, oldest first. */
export async function fetchMessages(conversationId: string, limit: number) {
  const supabase = await createServerSupabaseClient();
  const { data, count, error } = await supabase
    .from("messages")
    .select(
      "id, direction, sent_from, kind, body, status, problem, media_id, media_type, media_name, sent_at",
      { count: "exact" }
    )
    .eq("conversation_id", conversationId)
    .order("sent_at", { ascending: false })
    // WhatsApp's times have no fractions of a second.
    .order("created_at", { ascending: false })
    .range(0, limit - 1);
  if (error) throw error;
  return { messages: (data as Message[]).reverse(), total: count ?? data.length };
}

export async function fetchPermission(clientId: string): Promise<Permission | null> {
  const supabase = await createServerSupabaseClient();
  return fetchOne<Permission>(
    supabase
      .from("client_permissions")
      .select("allowed, source, note, recorded_at")
      .eq("client_id", clientId)
      .maybeSingle()
  );
}

/** What counts for a chat, which can come from another number than the client's own. */
async function fetchChatPermission(conversationId: string): Promise<Permission | null> {
  const supabase = await createServerSupabaseClient();
  return fetchOne<Permission>(
    supabase
      .from("conversation_permissions")
      .select("allowed, source, note, recorded_at")
      .eq("conversation_id", conversationId)
      .maybeSingle()
  );
}

/** The client of a conversation. */
export async function fetchChatClient(id: string, conversationId: string): Promise<ChatClient | null> {
  const [client, policies, permission] = await Promise.all([
    fetchClient(id),
    fetchPoliciesByClient(id),
    fetchChatPermission(conversationId)
  ]);
  if (!client) return null;
  const today = dayInIndia();

  return {
    id,
    name: client.name,
    phone: client.phone,
    permission,
    policies: policies.map((policy) => ({
      id: policy.id,
      name: `${policy.insurance_types.name} ${policy.policy_number ?? ""}`.trim(),
      typeName: policy.insurance_types.name,
      facts: policyFacts(policy.payments, policy.frequency, today, currentPayment(policy.payments))
    })),
    payments: policies
      .flatMap((policy) =>
        paymentsToMention(policy, policy.payments).map((payment) => ({
          ...payment,
          policyId: policy.id,
          payment: policy.payments.find(({ id }) => id === payment.id)!,
          isOverdue: paymentState({ status: "pending", due_date: payment.due_date }) === "overdue"
        }))
      )
      .sort(byDueDate)
  };
}
