import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchOne } from "@/lib/database";
import { whatsAppNumber } from "@/lib/phone";
import { cut } from "@/lib/text";
import { contactName, LONGEST_TEXT, whyNotAllowed } from "./message-rules";
import { conversationWith } from "./send-message";

// Messages in the agent's own WhatsApp. PolicyDesk cannot see them, so it writes
// down that WhatsApp was opened, asks whether the message was sent, and believes
// the answer.

const DUPLICATE_KEY = "23505";

export type OwnMessage = { id: string; clientId: string; text: string; paymentIds: string[] };

/** Returns why it was not recorded, or null. */
export async function recordOwnMessage(
  supabase: SupabaseClient,
  { id, clientId, text, paymentIds }: OwnMessage
): Promise<string | null> {
  const [client, permission] = await Promise.all([
    fetchOne<{ phone: string }>(supabase.from("clients").select("phone").eq("id", clientId).maybeSingle()),
    fetchOne<{ allowed: boolean }>(
      supabase.from("client_permissions").select("allowed").eq("client_id", clientId).maybeSingle()
    )
  ]);
  if (!client) return "This client does not exist any more.";
  const phone = whatsAppNumber(client.phone);
  if (!phone) return `"${client.phone}" is not a number WhatsApp can use.`;
  if (permission && !permission.allowed) return whyNotAllowed(permission);

  const { error } = await supabase.from("messages").insert({
    id,
    conversation_id: await conversationWith(supabase, phone),
    direction: "out",
    sent_from: "own_whatsapp",
    body: cut(text, LONGEST_TEXT),
    status: "opened"
  });
  // A repeated request may have to add what the first one did not get to.
  if (error && error.code !== DUPLICATE_KEY) throw error;

  if (paymentIds.length > 0) {
    // While the answer is open, the reminder card leaves this client out.
    const logs = await supabase.from("reminder_logs").upsert(
      paymentIds.map((payment_id) => ({
        id: logId(id, payment_id), payment_id, message_id: id, destination_phone: phone, status: "pending"
      })),
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (logs.error) throw logs.error;
  }
  return null;
}

function logId(messageId: string, paymentId: string): string {
  return createHash("sha256").update(messageId + paymentId).digest("hex").slice(0, 32);
}

export async function answerOwnMessage(supabase: SupabaseClient, id: string, sent: boolean) {
  // The reminders go first: once the message is answered, nobody asks again.
  const logs = supabase.from("reminder_logs");
  const answered = sent
    ? await logs
        .update({ status: "sent", sent_at: new Date().toISOString(), provider_response: "Sent from the agent's own WhatsApp, as the agent said." })
        .eq("message_id", id).eq("status", "pending")
    : await logs.delete().eq("message_id", id).eq("status", "pending");
  if (answered.error) throw answered.error;

  const messages = supabase.from("messages");
  const { error } = sent
    ? await messages.update({ status: "reported" }).eq("id", id).eq("status", "opened")
    : await messages.delete().eq("id", id).eq("status", "opened");
  if (error) throw error;
}

export async function answerStopQuestion(supabase: SupabaseClient, id: string, stop: boolean) {
  const { error } = await supabase.rpc("answer_stop_question", { p_message_id: id, p_stop: stop });
  if (error) throw error;
}

export type OpenQuestion = {
  id: string;
  /** "sent": did the agent send this? "stop": does the client want no more messages? */
  about: "sent" | "stop";
  name: string;
  text: string;
};

/** What only the agent can say, and has not said yet. */
export async function fetchOpenQuestions(supabase: SupabaseClient): Promise<OpenQuestion[]> {
  const { data, error } = await supabase
    .from("messages")
    .select("id, conversation_id, body, may_mean_stop")
    .or("status.eq.opened,may_mean_stop.is.true")
    .order("sent_at", { ascending: false })
    .limit(20);
  if (error) throw error;
  if (data.length === 0) return [];

  const talks = await supabase
    .from("conversation_overview")
    .select("id, client_name, contact_name, contact_phone")
    .in("id", data.map((message) => message.conversation_id));
  if (talks.error) throw talks.error;

  return data.map((message) => {
    const talk = talks.data.find(({ id }) => id === message.conversation_id);
    return {
      id: message.id,
      about: message.may_mean_stop ? "stop" : "sent",
      name: talk ? contactName(talk) : "this client",
      text: message.body
    };
  });
}
