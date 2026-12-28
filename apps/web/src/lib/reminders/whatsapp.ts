const WHATSAPP_URL = "https://graph.facebook.com/v22.0";
const MAX_TRIES = 3;
const TIMEOUT_MS = 15_000;

// No connection was made, so WhatsApp has certainly not received anything.
const NOT_CONNECTED = [
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT"
];

export const TEMPLATE_NAME = "payment_reminder_detail";
export const NOT_CONFIGURED = "WhatsApp is not set up on this server, so reminders cannot be sent.";

export type MessageResult =
  | { sent: true; messageId?: string }
  | { sent: false; reason: string; response: string; canRetry: boolean; mayHaveArrived?: boolean };

function readSettings() {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  return phoneNumberId && accessToken ? { phoneNumberId, accessToken } : null;
}

export function isWhatsAppConfigured(): boolean {
  return readSettings() !== null;
}

export async function sendWhatsAppMessage(
  phone: string,
  clientName: string,
  text: string
): Promise<MessageResult> {
  for (let tries = 1; ; tries++) {
    const result = await trySending(phone, clientName, text);
    if (result.sent || !result.canRetry || tries === MAX_TRIES) return result;
    // 1 second after the first try, 3 seconds after the second.
    await new Promise((resolve) => setTimeout(resolve, 1000 * 3 ** (tries - 1)));
  }
}

async function trySending(phone: string, clientName: string, text: string): Promise<MessageResult> {
  const settings = readSettings();
  if (!settings) return { sent: false, reason: NOT_CONFIGURED, response: "", canRetry: false };

  let response: Response;
  try {
    response = await fetch(`${WHATSAPP_URL}/${settings.phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${settings.accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: phone,
        type: "template",
        template: {
          name: TEMPLATE_NAME,
          language: { code: "en" },
          components: [
            {
              type: "body",
              parameters: [
                { type: "text", text: clientName },
                { type: "text", text }
              ]
            }
          ]
        }
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch (error) {
    const { name, cause } = error as Error & { cause?: { code?: string } };
    const response = String(cause ?? error);

    if (name !== "TimeoutError" && (!cause || NOT_CONNECTED.includes(cause.code ?? ""))) {
      return { sent: false, reason: "WhatsApp could not be reached.", response, canRetry: true };
    }

    // WhatsApp may have accepted the message although its answer never came, so
    // trying again could send it twice.
    return {
      sent: false,
      reason: "WhatsApp did not answer. The message may still have arrived.",
      response,
      canRetry: false,
      mayHaveArrived: true
    };
  }

  const reply = await response.json().catch(() => null);
  if (response.ok) return { sent: true, messageId: reply?.messages?.[0]?.id };

  const details = reply?.error?.error_data?.details ?? reply?.error?.message ?? `error ${response.status}`;
  return {
    sent: false,
    reason: `WhatsApp did not accept the message: ${details}`,
    response: reply ? JSON.stringify(reply) : `HTTP ${response.status}`,
    canRetry: response.status === 429 || response.status >= 500
  };
}
