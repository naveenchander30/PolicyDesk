import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchOne } from "@/lib/database";
import { NOT_CONNECTED, noteFailure, openConnection } from "@/lib/whatsapp/connection";
import { fillIn } from "@/lib/whatsapp/template-text";
import { listTemplates, templateContent, whyNotFilledIn } from "@/lib/whatsapp/templates";
import { freeTextUntil, LONGEST_TEXT, whyNotAllowed } from "./message-rules";
import { deliver } from "./send-message";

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
    return withoutResponse(await deliver(supabase, access, {
      id: message.id, conversationId: talk.id, to, kind: "text", body: text, content: { type: "text", text: { body: text } }
    }));
  }

  const notAllowed = await whyNoTemplate(supabase, talk);
  if (notAllowed) return { refused: notAllowed };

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

  return withoutResponse(await deliver(supabase, access, {
    id: message.id, conversationId: talk.id, to, kind: "template", body: fillIn(template, values as string[]),
    templateName: template.name, content: templateContent(template, values as string[])
  }));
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

/** Meta's raw answer is for the reminder log only. */
function withoutResponse(delivery: Awaited<ReturnType<typeof deliver>>): ReplyAnswer {
  return "problem" in delivery ? { status: delivery.status, problem: delivery.problem } : { status: delivery.status };
}
