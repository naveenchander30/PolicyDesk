import { isCertainRefusal, isTokenProblem, isTooBusy, plainReason } from "./reasons";

const GRAPH_VERSION = "v27.0";
const TIMEOUT_MS = 15_000;
const MAX_TRIES = 3;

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

export type Failure = {
  ok: false;
  reason: string;
  /** What WhatsApp answered, for the log. */
  response: string;
  /** The request was certainly turned away, and may work in a moment. */
  canRetry: boolean;
  /** No clear answer came, so the request may have worked. */
  mayHaveArrived: boolean;
  isTokenProblem: boolean;
  /** Asking again will never help. */
  isFinal: boolean;
};

export type Answer<T> = { ok: true; data: T } | Failure;

/**
 * The address of the local stand-in, in demo mode. Only this computer is
 * accepted, so a wrong setting can never send a real token to another server.
 */
export function demoUrl(): string | null {
  const setting = process.env.WHATSAPP_DEMO_URL?.trim();
  if (!setting) return null;
  const { origin, hostname } = new URL(setting);
  if (!["localhost", "127.0.0.1"].includes(hostname)) {
    throw new Error("WHATSAPP_DEMO_URL must be an address on this computer, like http://localhost:3200.");
  }
  return origin;
}

function fail(reason: string, response: string, more: Partial<Failure> = {}): Failure {
  return { ok: false, reason, response, canRetry: false, mayHaveArrived: false, isTokenProblem: false, isFinal: false, ...more };
}

/** One request to Meta. The path is made of ids that callers have checked with isMetaId(). */
export async function askMeta<T>(accessToken: string, path: string, body?: object): Promise<Answer<T>> {
  let response: Response;
  let reply;
  try {
    response = await fetch(`${demoUrl() ?? "https://graph.facebook.com"}/${GRAPH_VERSION}/${path}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${accessToken}`, ...(body && { "Content-Type": "application/json" }) },
      body: body && JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    const text = await response.text();
    reply = parse(text);
  } catch (error) {
    const { name, cause } = error as Error & { cause?: { code?: string } };
    const detail = String(cause ?? error);

    if (name !== "TimeoutError" && NOT_CONNECTED.includes(cause?.code ?? "")) {
      return fail("WhatsApp could not be reached.", detail, { canRetry: true });
    }
    return fail("WhatsApp did not answer.", detail, { mayHaveArrived: true });
  }

  if (response.ok && reply) return { ok: true, data: reply as T };

  const error = reply?.error as { code?: number; message?: string; error_data?: { details?: string } } | undefined;
  if (error) {
    return fail(plainReason(error.code, error.error_data?.details ?? error.message), JSON.stringify(reply), {
      canRetry: response.status === 429 || isTooBusy(error.code),
      // Meta's own failures can come after it accepted the message.
      mayHaveArrived: response.status >= 500 && !isCertainRefusal(error.code),
      isTokenProblem: isTokenProblem(error.code)
    });
  }

  // Something in between answered instead of WhatsApp. Only "too many requests"
  // says that the request was turned away. After "out of order" nobody knows how
  // far it got.
  return fail(`WhatsApp is out of order (error ${response.status}).`, `HTTP ${response.status}`, {
    canRetry: response.status === 429,
    mayHaveArrived: response.ok || response.status >= 500
  });
}

function parse(text: string): Record<string, unknown> | null {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Meta's ids are plain numbers. Anything else could turn a request into another one. */
export function isMetaId(text: string): boolean {
  return /^\d{5,25}$/.test(text);
}

export type PhoneNumber = {
  id: string;
  verified_name?: string;
  display_phone_number?: string;
  quality_rating?: string;
  /** "CONNECTED" when the number can send and receive. */
  status?: string;
};

/** The number with this id in this account, with its name, quality and status. */
export async function readNumber(accessToken: string, accountId: string, numberId: string): Promise<Answer<PhoneNumber>> {
  const answer = await askMeta<{ data: PhoneNumber[] }>(
    accessToken,
    `${accountId}/phone_numbers?fields=id,verified_name,display_phone_number,quality_rating,status&limit=100`
  );
  if (!answer.ok) return answer;
  const number = answer.data.data?.find(({ id }) => id === numberId);
  return number
    ? { ok: true, data: number }
    : fail("This WhatsApp account has no number with this phone number ID. Check both IDs in Meta's API Setup.", "");
}

/** Asks Meta to deliver this account's messages to the app. Without it the address in Meta's dashboard stays silent. */
export function subscribe(accessToken: string, accountId: string): Promise<Answer<{ success: boolean }>> {
  return askMeta(accessToken, `${accountId}/subscribed_apps`, {});
}

/**
 * Makes a new number usable. Meta offers this only here, not in its own screens.
 * The PIN becomes the number's two-step verification PIN, or has to be that PIN
 * when there is one. Meta allows 10 tries in 72 hours.
 */
export function registerNumber(accessToken: string, numberId: string, pin: string): Promise<Answer<{ success: boolean }>> {
  return askMeta(accessToken, `${numberId}/register`, { messaging_product: "whatsapp", pin });
}

export type OutgoingMessage = {
  /** Our own id. WhatsApp sends it back with every status. */
  id: string;
  /** A phone number, or the user id of someone who hides it. */
  to: { phone: string | null; userId: string | null };
  content: { type: "text"; text: { body: string } } | { type: "template"; template: object };
};

export async function sendMessage(
  accessToken: string,
  numberId: string,
  { id, to, content }: OutgoingMessage,
  mayStillGo: () => Promise<boolean> = async () => true
): Promise<Answer<{ messages?: { id: string }[] }>> {
  for (let tries = 1; ; tries++) {
    const answer = await askMeta<{ messages?: { id: string }[] }>(accessToken, `${numberId}/messages`, {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...(to.phone ? { to: to.phone } : { recipient: to.userId }),
      biz_opaque_callback_data: id,
      ...content
    });
    if (answer.ok || !answer.canRetry || tries === MAX_TRIES) return answer;
    // 1 second after the first try, 3 seconds after the second.
    await new Promise((resolve) => setTimeout(resolve, 1000 * 3 ** (tries - 1)));
    if (!(await mayStillGo().catch(() => false))) return answer;
  }
}

/** Where Meta keeps files. The token goes nowhere else, whatever an answer says. */
function isMetaFileAddress(address: string): boolean {
  const { protocol, origin, hostname } = new URL(address);
  if (demoUrl()) return origin === demoUrl();
  return protocol === "https:" && /(^|\.)(fbsbx\.com|facebook\.com|whatsapp\.net|fbcdn\.net)$/.test(hostname);
}

/** Downloads a received file. Stops as soon as it is larger than allowed, whatever size was announced. */
export async function downloadFile(accessToken: string, mediaId: string, maxBytes: number): Promise<Answer<Uint8Array<ArrayBuffer>>> {
  const answer = await askMeta<{ url?: string; file_size?: number | string }>(accessToken, mediaId);
  if (!answer.ok) return answer;
  const { url, file_size } = answer.data;
  if (!url || !isMetaFileAddress(url)) return fail("WhatsApp gave no address for this file.", "");
  if (Number(file_size) > maxBytes) return fail(TOO_LARGE, "", { isFinal: true });

  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(60_000)
    });
    if (response.status === 404 || response.status === 410) {
      return fail("WhatsApp no longer has this file. Ask the client to send it again.", `HTTP ${response.status}`, { isFinal: true });
    }
    if (!response.ok || !response.body) {
      return fail("The file could not be downloaded from WhatsApp. Try again later.", `HTTP ${response.status}`);
    }

    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += part.length;
      if (size > maxBytes) return fail(TOO_LARGE, "", { isFinal: true });
      parts.push(part);
    }
    return { ok: true, data: new Uint8Array(Buffer.concat(parts)) };
  } catch (error) {
    return fail("The file could not be downloaded from WhatsApp.", String(error));
  }
}

export const TOO_LARGE = "This file is larger than 16 MB. Ask the client to send it by email.";
