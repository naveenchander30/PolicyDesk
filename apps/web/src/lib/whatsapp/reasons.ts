// Meta's error codes in words an agent can act on. Its own list:
// developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes

import { cut } from "@/lib/text";

const TOKEN = "WhatsApp refused the access token. Enter a new one in Settings.";
const TOO_MANY = "Too many messages were sent in a short time. Try again later.";
const TOO_MANY_PINS = "A wrong PIN was entered too often. Wait a while before you try again.";
export const NOT_REGISTERED =
  "Your number is not registered with WhatsApp yet, so it cannot send or receive. Enter a PIN for it in Settings and save.";
const TEMPLATE_VALUES = "The template expects other values than were sent. Check it in WhatsApp Manager.";

const REASONS: Record<number, string> = {
  0: TOKEN,
  3: TOKEN,
  10: TOKEN,
  190: TOKEN,
  4: TOO_MANY,
  80007: TOO_MANY,
  130429: TOO_MANY,
  131056: "Too many messages went to this client in a short time. Wait a few minutes.",
  368: "Meta has restricted this WhatsApp account. Look in WhatsApp Manager for the reason.",
  131031: "Meta has restricted this WhatsApp account. Look in WhatsApp Manager for the reason.",
  131048: "WhatsApp is limiting this number, because clients blocked or reported earlier messages.",
  130403: "You have blocked this person on WhatsApp.",
  131005: TOKEN,
  131021: "This is your own WhatsApp Business number.",
  131026: "This number cannot receive the message. It may not be on WhatsApp, or its app is too old.",
  131030: "Meta's test number can only write to numbers on its list. Add this one in Meta's dashboard, or connect your own number.",
  131037: "WhatsApp has not approved the display name of your number yet.",
  131042: "WhatsApp needs a payment method. Add one in Meta Business Suite, under Billing.",
  131045: NOT_REGISTERED,
  133010: NOT_REGISTERED,
  133005: "This is not the PIN of the number. If you do not know it, set a new one in WhatsApp Manager, under Account tools, Phone numbers, Two-step verification.",
  133006: "This number is not verified yet. Verify it with a text message or a call in WhatsApp Manager, under Account tools, Phone numbers.",
  133008: TOO_MANY_PINS,
  133009: TOO_MANY_PINS,
  133015: "This number was deleted at Meta a moment ago. Wait 5 minutes and try again.",
  133016: "This number was registered too often in a short time. Meta allows the next try after 72 hours.",
  131047: "More than 24 hours have passed since the client last wrote. Use a template.",
  131049: "WhatsApp held this message back, because the client has had many business messages lately.",
  131050: "The client has turned off this kind of message.",
  131052: "WhatsApp could not pass on the file that the client sent.",
  132000: TEMPLATE_VALUES,
  132012: TEMPLATE_VALUES,
  132018: TEMPLATE_VALUES,
  132001: "This template does not exist in your WhatsApp account in this language, or is not approved yet.",
  132005: "The text is too long for this template.",
  132007: "The text breaks a WhatsApp rule for templates.",
  132015: "WhatsApp has paused this template, because clients reported it.",
  132016: "WhatsApp has switched this template off for good, because clients reported it."
};

export function isTooBusy(code: number | undefined): boolean {
  return code !== undefined && REASONS[code] === TOO_MANY;
}

/** Codes that name a reason why the message was not taken. The others, such as 1, 2 and 131000, only say that something broke. */
export function isCertainRefusal(code: number | undefined): boolean {
  return code !== undefined && (REASONS[code] !== undefined || isTokenProblem(code));
}

export function isTokenProblem(code: number | undefined): boolean {
  return code !== undefined && (REASONS[code] === TOKEN || (code >= 200 && code < 300));
}

export function plainReason(code: number | undefined, details?: string): string {
  if (code !== undefined && REASONS[code]) return REASONS[code];
  if (isTokenProblem(code)) return TOKEN;
  return `WhatsApp reported a problem: ${cut(details || `error ${code ?? "without a number"}`, 300)}`;
}
