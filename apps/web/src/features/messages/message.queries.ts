import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { recordStore } from "@/lib/record-store";
import type { PaymentToMention } from "@policydesk/shared/own-message";
import { amountOwed } from "@policydesk/shared/payment-status";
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

/**
 * Records whose conversation this is. "null" goes back to finding the client by number. `seen` is the client it was linked
 * to on the screen. When it was linked to somebody else since, that stays.
 */
export async function linkClient(conversationId: string, clientId: string | null, seen: string | null) {
  const store = recordStore<{ client_id: string | null }>("conversations", { id: conversationId });
  if (await store.write({ client_id: clientId }, { client_id: seen })) return;
  const now = await store.read();
  if (!now) throw new Error("This conversation was deleted in the meantime.");
  if (now.client_id !== clientId) throw new Error("This conversation was linked to a client in the meantime. Nothing was saved. Load the page again to see it.");
}

export async function recordPermission(clientIds: string[], allowed: boolean, source: string, note: string) {
  const { error } = await createBrowserSupabaseClient()
    .from("message_permissions")
    .insert(clientIds.map((client_id) => ({ client_id, allowed, source, note: note.toWellFormed().trim() || null })));
  if (error) throw error;
}

/** The same payments as they are now. Those that are paid or deleted are left out, because there is nothing to remind of. */
export async function fetchStillOpen(payments: PaymentToMention[]): Promise<PaymentToMention[]> {
  if (payments.length === 0) return [];
  const { data, error } = await createBrowserSupabaseClient()
    .from("payments")
    .select("id, status, due_date, amount_due, amount_paid")
    .in("id", payments.map(({ id }) => id));
  if (error) throw error;
  const now = new Map(data.map((payment) => [payment.id, payment]));
  return payments.flatMap((payment) => {
    const row = now.get(payment.id);
    const owed = row ? amountOwed(row) : 0;
    return owed > 0 ? [{ ...payment, owed, due_date: row!.due_date }] : [];
  });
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
