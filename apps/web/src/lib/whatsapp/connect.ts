import type { SupabaseClient } from "@supabase/supabase-js";
import { type Access, fetchConnection, noteFailure, noteProblem, openSecrets } from "./connection";
import { isMetaId, type PhoneNumber, readNumber, subscribe } from "./graph";
import { encrypt, hasServerSecret, isWebhookId, newWebhookId, SECRET_KEY_HELP, serverKeyHash } from "./secrets";
import { findReminderTemplate, listTemplates, REMINDER_TEMPLATE_MISSING } from "./templates";

export type ConnectionForm = Partial<Record<"numberId" | "accountId" | "accessToken" | "appSecret", unknown>>;

export type ConnectionCheck = {
  name: string | null;
  number: string | null;
  quality: string | null;
  /** Something that does not stop messages, but needs attention. */
  warnings: string[];
};

type Result = { refused: string } | ConnectionCheck;

const typed = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** Checks the details with Meta, and saves them only when they work. */
export async function connect(supabase: SupabaseClient, form: ConnectionForm): Promise<Result> {
  if (!hasServerSecret()) return { refused: SECRET_KEY_HELP };

  const numberId = typed(form.numberId);
  const accountId = typed(form.accountId);
  const accessToken = typed(form.accessToken);
  const appSecret = typed(form.appSecret);
  if (!isMetaId(numberId)) return { refused: "The phone number ID has only digits. It is not the phone number itself." };
  if (!isMetaId(accountId)) return { refused: "The WhatsApp Business account ID has only digits." };
  if (accessToken && !/^[\x21-\x7e]{20,1000}$/.test(accessToken)) return { refused: "The access token is not complete. Copy it again." };
  if (appSecret && !/^[0-9a-f]{32}$/i.test(appSecret)) return { refused: "The app secret has 32 characters, 0-9 and a-f. Copy it again." };

  const current = await fetchConnection(supabase);
  if ((!accessToken || !appSecret) && !current) return { refused: "Enter the access token and the app secret." };
  const webhookId = current && isWebhookId(current.webhook_id) ? current.webhook_id : newWebhookId();
  if (webhookId !== current?.webhook_id && (!accessToken || !appSecret)) return { refused: "Enter the access token and the app secret." };

  let token = accessToken;
  if (!token) {
    const stored = await openSecrets(supabase, webhookId).catch(() => null);
    if (!stored) return { refused: "The saved access token cannot be read any more. Enter it and the app secret again." };
    token = stored.accessToken;
  }

  const number = await readNumber(token, accountId, numberId);
  if (!number.ok) return { refused: `Not saved. ${number.reason}` };
  const subscribed = await subscribe(token, accountId);
  if (!subscribed.ok) return { refused: `Not saved, because WhatsApp would not deliver messages. ${subscribed.reason}` };

  const { error } = await supabase.rpc("connect_channel", {
    p_external_id: numberId,
    p_account_id: accountId,
    p_webhook_id: webhookId,
    p_server_key_hash: serverKeyHash(webhookId),
    p_access_token: accessToken ? encrypt(accessToken, "token", webhookId) : null,
    p_app_secret: appSecret ? encrypt(appSecret, "secret", webhookId) : null,
    p_display_name: number.data.verified_name ?? null,
    p_display_address: number.data.display_phone_number ?? null,
    p_quality: number.data.quality_rating ?? null
  });
  if (error) throw error;

  return describe(number.data, await templateWarnings(token, accountId));
}

/** Asks Meta about a saved connection, and keeps what it says. */
export async function checkConnection(supabase: SupabaseClient, access: Access): Promise<Result> {
  const { connection, accessToken } = access;
  const number = await readNumber(accessToken, connection.account_id, connection.external_id);
  if (!number.ok) {
    await noteFailure(supabase, access, number);
    return { refused: number.reason };
  }

  const { error } = await supabase
    .from("channel_connections")
    .update({
      display_name: number.data.verified_name ?? null,
      display_address: number.data.display_phone_number ?? null,
      quality: number.data.quality_rating ?? null,
      checked_at: new Date().toISOString()
    })
    .eq("id", connection.id);
  if (error) throw error;

  const warnings = await templateWarnings(accessToken, connection.account_id);
  await noteProblem(supabase, access, warnings[0] ?? null);
  return describe(number.data, warnings);
}

async function templateWarnings(accessToken: string, accountId: string): Promise<string[]> {
  const templates = await listTemplates(accessToken, accountId);
  if (!templates.ok) return [`The templates could not be read. ${templates.reason}`];
  return findReminderTemplate(templates.data) ? [] : [REMINDER_TEMPLATE_MISSING];
}

function describe(number: PhoneNumber, warnings: string[]): ConnectionCheck {
  return {
    name: number.verified_name ?? null,
    number: number.display_phone_number ?? null,
    quality: number.quality_rating ?? null,
    warnings
  };
}
