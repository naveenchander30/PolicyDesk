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
  /** This id was used before, or the message is not wanted any more. Nothing was sent now. */
  | { status: "repeated" };

type Steps = {
  /** Writes the message down, before it is sent. "false" means that it must not be sent. */
  record?: () => Promise<boolean>;
  /** Asked again before each further try, which can be seconds later. */
  mayStillGo?: () => Promise<boolean>;
};

/** Writes the message down, sends it, and writes down what came of it. */
export async function deliver(supabase: SupabaseClient, access: Access, draft: Draft, steps: Steps = {}): Promise<Delivery> {
  const { record = () => recordMessage(supabase, draft), mayStillGo } = steps;
  try {
    if (!(await record())) return { status: "repeated" };
  } catch (error) {
    return { status: "failed", problem: `Not sent, because it could not be recorded. ${errorMessage(error)}`, response: "" };
  }

  const answer = await sendMessage(access.accessToken, access.connection.external_id, draft, mayStillGo);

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

async function recordMessage(supabase: SupabaseClient, draft: Draft): Promise<boolean> {
  const { error } = await supabase.from("messages").insert({
    id: draft.id,
    conversation_id: draft.conversationId,
    direction: "out",
    kind: draft.kind,
    body: draft.body,
    template_name: draft.templateName ?? null,
    status: "pending"
  });
  if (error && error.code !== DUPLICATE_KEY) throw error;
  return !error;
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
