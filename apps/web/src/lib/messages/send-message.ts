import type { SupabaseClient } from "@supabase/supabase-js";
import { errorMessage } from "@policydesk/shared/errors";
import { type Access, noteFailure } from "@/lib/whatsapp/connection";
import { type OutgoingMessage, sendMessage } from "@/lib/whatsapp/graph";

const DUPLICATE_KEY = "23505";

export type Draft = {
  /** Chosen before sending. The database accepts it only once, so pressing twice sends once. */
  id: string;
  conversationId: string;
  to: OutgoingMessage["to"];
  kind: "text" | "template";
  body: string;
  templateName?: string;
  content: OutgoingMessage["content"];
};

export type Delivery =
  | { status: "sent"; externalId?: string }
  | { status: "failed" | "unsure"; problem: string; response: string }
  /** This id was used before, so nothing was sent now. */
  | { status: "repeated" };

/** Writes the message down, sends it, and writes down what came of it. */
export async function deliver(
  supabase: SupabaseClient,
  access: Access,
  draft: Draft,
  /** Runs when the message is recorded and before it is sent. "false" cancels it. */
  beforeSending: () => Promise<boolean> = async () => true
): Promise<Delivery> {
  const { error } = await supabase.from("messages").insert({
    id: draft.id,
    conversation_id: draft.conversationId,
    direction: "out",
    kind: draft.kind,
    body: draft.body,
    template_name: draft.templateName ?? null,
    status: "pending"
  });
  if (error?.code === DUPLICATE_KEY) return { status: "repeated" };
  if (error) return notRecorded(error);

  try {
    if (!(await beforeSending())) {
      await supabase.from("messages").delete().eq("id", draft.id).eq("status", "pending");
      return { status: "repeated" };
    }
  } catch (error) {
    await supabase.from("messages").delete().eq("id", draft.id).eq("status", "pending");
    return notRecorded(error);
  }

  const answer = await sendMessage(access.accessToken, access.connection.external_id, draft);

  // When this update fails, the message stays "pending" and is shown as "not
  // sure". The news from WhatsApp carries our id and settles it later.
  if (answer.ok) {
    const externalId = answer.data.messages?.[0]?.id;
    await supabase.from("messages").update({ status: "sent", external_id: externalId }).eq("id", draft.id);
    return { status: "sent", externalId };
  }

  await noteFailure(supabase, access, answer);
  const status = answer.mayHaveArrived ? "unsure" : "failed";
  const problem = answer.mayHaveArrived
    ? `${answer.reason} The message may still have arrived. Ask the client before you send it again.`
    : answer.reason;
  await supabase.from("messages").update({ status, problem }).eq("id", draft.id);
  return { status, problem, response: answer.response };
}

function notRecorded(error: unknown): Delivery {
  return { status: "failed", problem: `Not sent, because it could not be recorded. ${errorMessage(error)}`, response: "" };
}

/** The conversation with a phone number. Makes one if there is none. */
export async function conversationWith(supabase: SupabaseClient, phone: string): Promise<string> {
  const { data, error } = await supabase
    .from("conversations")
    .upsert({ channel: "whatsapp", contact_phone: phone }, { onConflict: "owner_id,channel,contact_phone" })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

type SendAnswer = { status: MessageStatus | "repeated"; problem?: string };
