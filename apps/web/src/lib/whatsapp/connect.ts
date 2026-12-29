import type { SupabaseClient } from "@supabase/supabase-js";
import { type Access, fetchConnection, KEY_CHANGED, noteFailure, noteProblem, openSecrets } from "./connection";
import { isMetaId, type PhoneNumber, readNumber, registerNumber, subscribe } from "./graph";
import { NOT_REGISTERED } from "./reasons";
import { encrypt, hasServerSecret, isWebhookId, newWebhookId, SECRET_KEY_HELP, serverKeyHash } from "./secrets";
import { findReminderTemplate, listTemplates, REMINDER_TEMPLATE_MISSING } from "./templates";

export type ConnectionForm = Partial<Record<"numberId" | "accountId" | "accessToken" | "appSecret" | "pin", unknown>> & {
  /** The phone number ID that the page showed, or empty for none. Left out, nothing is compared. */
  seen?: unknown;
};

export const CONNECTION_CHANGED = "The connection was changed on another device in the meantime. Nothing was saved. Load the page again to see it.";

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
  const pin = typed(form.pin);
  if (!isMetaId(numberId)) return { refused: "The phone number ID has only digits. It is not the phone number itself." };
  if (!isMetaId(accountId)) return { refused: "The WhatsApp Business account ID has only digits." };
  if (accessToken && !/^[\x21-\x7e]{20,1000}$/.test(accessToken)) return { refused: "The access token is not complete. Copy it again." };
  if (appSecret && !/^[0-9a-f]{32}$/i.test(appSecret)) return { refused: "The app secret has 32 characters, 0-9 and a-f. Copy it again." };
  if (pin && !/^\d{6}$/.test(pin)) return { refused: "The PIN has 6 digits." };

  const current = await fetchConnection(supabase);
  // The same number is no contradiction: the answer to an earlier try may have been lost.
  if (typeof form.seen === "string" && ![form.seen, numberId].includes(current?.external_id ?? "")) return { refused: CONNECTION_CHANGED };
  const webhookId = current && isWebhookId(current.webhook_id) ? current.webhook_id : newWebhookId();
  let token = accessToken;
  if (!accessToken || !appSecret) {
    if (webhookId !== current?.webhook_id) return { refused: "Enter the access token and the app secret." };
    // An empty field keeps what is saved, so that has to be readable. After a
    // change of the server's key the new half would otherwise hide that the old
    // half is lost.
    const stored = await openSecrets(supabase, webhookId);
    if (!stored) return { refused: `Not saved. ${KEY_CHANGED}` };
    token ||= stored.accessToken;
  }

  let number = await readNumber(token, accountId, numberId);
  if (!number.ok) return { refused: `Not saved. ${number.reason}` };
  const subscribed = await subscribe(token, accountId);
  if (!subscribed.ok) return { refused: `Not saved, because WhatsApp would not deliver messages. ${subscribed.reason}` };

  if (isUnregistered(number.data)) {
    if (!pin) return { refused: PIN_NEEDED };
    const registered = await registerNumber(token, numberId, pin);
    if (!registered.ok) return { refused: `Not saved, because WhatsApp did not register the number. ${registered.reason}` };
    number = await readNumber(token, accountId, numberId);
    if (!number.ok) return { refused: `The number is registered, but not saved. Try again without a PIN. ${number.reason}` };
  }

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

  const warnings = [...numberWarnings(number.data), ...(await templateWarnings(token, accountId))];
  const connection = await fetchConnection(supabase);
  if (connection) await noteProblem(supabase, { connection, accessToken: token }, warnings[0] ?? null);
  return describe(number.data, warnings);
}

const PIN_NEEDED =
  "Not saved. This number is not registered with WhatsApp yet. Enter a PIN of 6 digits: for a new number choose one and write " +
  "it down, for a number that already has a two-step verification PIN enter that one.";

function isUnregistered({ status }: PhoneNumber): boolean {
  return status === "PENDING" || status === "DISCONNECTED";
}

function numberWarnings(number: PhoneNumber): string[] {
  if (number.status === "CONNECTED") return [];
  if (isUnregistered(number)) return [NOT_REGISTERED];
  return [
    `WhatsApp gives the status of this number as "${number.status ?? "unknown"}" instead of "connected", so messages may not ` +
    "arrive or go out. Look at it in WhatsApp Manager, under Account tools, Phone numbers."
  ];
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

  const warnings = [...numberWarnings(number.data), ...(await templateWarnings(accessToken, connection.account_id))];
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
