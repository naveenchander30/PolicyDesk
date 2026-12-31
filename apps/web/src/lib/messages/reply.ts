import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchOne } from "@/lib/database";
import { NOT_CONNECTED, noteFailure, openConnection } from "@/lib/whatsapp/connection";
import { fillIn } from "@policydesk/shared/template-text";
import { listTemplates, templateContent, whyNotFilledIn } from "@/lib/whatsapp/templates";
import { freeTextUntil, LONGEST_TEXT, type MessageStatus, whyNotAllowed } from "./message-rules";
import { deliver, type Delivery } from "./send-message";

export type MessageToSend = {
  id: string;
  conversationId: string;
  text?: unknown;
  template?: { name?: unknown; language?: unknown; values?: unknown };
};

export type ReplyAnswer = { refused: string } | { status: "sent" | "failed" | "unsure" | "repeated"; problem?: string };

type Talk = {
  id: string;
  contact_phone: string | null;
  contact_user_id: string | null;
  last_inbound_at: string | null;
  last_inbound_to: string | null;
  client_id: string | null;
  client_matches: number;
};

/** Sends one message from the Messages screen. All rules are checked here again, whatever the screen allowed. */
export async function sendInConversation(supabase: SupabaseClient, message: MessageToSend): Promise<ReplyAnswer> {
  const access = await openConnection(supabase);
  if (!access) return { refused: NOT_CONNECTED };

  const talk = await fetchOne<Talk>(
    supabase
      .from("conversation_overview")
      .select("id, contact_phone, contact_user_id, last_inbound_at, last_inbound_to, client_id, client_matches")
      .eq("id", message.conversationId)
      .maybeSingle()
  );
  if (!talk) return { refused: "This conversation does not exist any more." };

  const to = { phone: talk.contact_phone, userId: talk.contact_user_id };

  if (!message.template) {
    const text = typeof message.text === "string" ? message.text.toWellFormed().trim() : "";
    if (!text) return { refused: "Write a message first." };
    if (text.length > LONGEST_TEXT) return { refused: `A message can have at most ${LONGEST_TEXT} characters.` };
    if (!freeTextUntil(talk, access.connection.external_id)) {
      return { refused: "More than 24 hours have passed since the client last wrote. Use a template." };
    }
    return report(supabase, message.id, await deliver(supabase, access, {
      id: message.id, conversationId: talk.id, to, kind: "text", body: text, content: { type: "text", text: { body: text } }
    }));
  }

  // Asked again, because a template can be paused at any time.
  const templates = await listTemplates(access.accessToken, access.connection.account_id);
  if (!templates.ok) {
    await noteFailure(supabase, access, templates);
    return { refused: `Nothing was sent. ${templates.reason}` };
  }
  const { name, language, values } = message.template;
  const template = templates.data.find((option) => option.name === name && option.language === language);
  if (!template) return { refused: "This template is not approved any more. Choose another one." };
  const notFilledIn = whyNotFilledIn(template, values);
  if (notFilledIn) return { refused: notFilledIn };

  // The last thing before sending, because asking for the templates takes a while.
  const notAllowed = await whyNoTemplate(supabase, talk);
  if (notAllowed) return { refused: notAllowed };

  return report(supabase, message.id, await deliver(supabase, access, {
    id: message.id, conversationId: talk.id, to, kind: "template", body: fillIn(template, values as string[]),
    templateName: template.name, content: templateContent(template, values as string[])
  }, { mayStillGo: async () => !(await whyNoTemplate(supabase, talk)) }));
}

/** Why a template must not go to this contact. Null when it may. */
async function whyNoTemplate(supabase: SupabaseClient, talk: Talk): Promise<string | null> {
  if (talk.client_matches > 1) return "Several clients have this number. Choose first which client this is.";
  if (!talk.client_id) return "Add this number as a client, or link it to one, before you send a template.";

  const permission = await fetchOne<{ allowed: boolean }>(
    supabase.from("conversation_permissions").select("allowed").eq("conversation_id", talk.id).maybeSingle()
  );
  return whyNotAllowed(permission);
}

/** What the screen is told. Meta's raw answer is for the reminder log only. */
async function report(supabase: SupabaseClient, id: string, delivery: Delivery): Promise<ReplyAnswer> {
  if (delivery.status === "sent") return { status: "sent" };
  if (delivery.status !== "repeated") return { status: delivery.status, problem: delivery.problem };

  // The first answer got lost, so the agent pressed again. What became of the
  // message then is the answer to both.
  const earlier = await fetchOne<{ status: MessageStatus; problem: string | null }>(
    supabase.from("messages").select("status, problem").eq("id", id).maybeSingle()
  );
  if (earlier?.status === "failed") return { status: "failed", problem: earlier.problem ?? undefined };
  if (earlier?.status === "pending" || earlier?.status === "unsure") return { status: "unsure", problem: earlier.problem ?? undefined };
  return { status: "repeated" };
}
