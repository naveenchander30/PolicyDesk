import { dayInIndia, formatDate } from "@policydesk/shared/dates";

const HOUR_MS = 60 * 60 * 1000;
const WINDOW_MS = 24 * HOUR_MS;
// A message is sent within seconds. If it still says "pending" after this, the
// server stopped halfway and nobody knows whether it went out.
const PENDING_FOR_MS = 2 * 60 * 1000;

export const LONGEST_TEXT = 4096;

export type MessageStatus =
  | "received" | "opened" | "reported" | "pending" | "unsure" | "sent" | "failed" | "delivered" | "read";

type WindowFacts = { last_inbound_at: string | null; last_inbound_to: string | null };

/**
 * Until when WhatsApp accepts a free text: 24 hours after the client's last
 * message to this same number. Null when that time is over or never began.
 */
export function freeTextUntil(
  { last_inbound_at, last_inbound_to }: WindowFacts,
  connectedNumber: string,
  now: Date = new Date()
): Date | null {
  if (!last_inbound_at || last_inbound_to !== connectedNumber) return null;
  const end = new Date(Date.parse(last_inbound_at) + WINDOW_MS);
  return end > now ? end : null;
}

/** "5 hours 10 minutes". Rounded down, so it never promises too much. */
export function timeLeft(until: Date, now: Date = new Date()): string {
  const minutes = Math.floor((until.getTime() - now.getTime()) / 60_000);
  if (minutes < 1) return "less than a minute";
  const parts = [[Math.floor(minutes / 60), "hour"], [minutes % 60, "minute"]] as const;
  return parts.filter(([n]) => n > 0).map(([n, unit]) => `${n} ${unit}${n === 1 ? "" : "s"}`).join(" ");
}

/** "11:30 am" in India. */
export function timeInIndia(moment: string): string {
  const india = new Date(Date.parse(moment) + 5.5 * HOUR_MS);
  const hour = india.getUTCHours();
  return `${hour % 12 || 12}:${String(india.getUTCMinutes()).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

/** "Today", "Yesterday" or "15 Dec 2026", by the calendar in India. */
export function dayLabel(moment: string, now: Date = new Date()): string {
  const day = dayInIndia(new Date(moment));
  if (day === dayInIndia(now)) return "Today";
  if (day === dayInIndia(new Date(now.getTime() - 24 * HOUR_MS))) return "Yesterday";
  return formatDate(day);
}

const STATUS_TEXT: Record<MessageStatus, string> = {
  received: "",
  opened: "Opened in your own WhatsApp",
  reported: "Sent from your own WhatsApp, as you told us",
  pending: "Sending",
  unsure: "Not sure if it was sent",
  sent: "Sent",
  failed: "Not sent",
  delivered: "Delivered",
  read: "Read"
};

type StatusFacts = { status: MessageStatus; sent_at: string };

/** Whether nobody knows if this message went out. */
export function isStuck({ status, sent_at }: StatusFacts, now: Date = new Date()): boolean {
  return status === "pending" && now.getTime() - Date.parse(sent_at) > PENDING_FOR_MS;
}

export function statusText(message: StatusFacts, now: Date = new Date()): string {
  return STATUS_TEXT[isStuck(message, now) ? "unsure" : message.status];
}

// Words around a request that do not change it: "Please stop, sir. Thank you".
const POLITE =
  "please|pls|plz|kindly|sir|madam|maam|bhai|bhaiya|ji|hi|hello|ok|okay|thanks|thank you|dhanyavad|kripya|plij|" +
  "कृपया|जी|सर|भाई|धन्यवाद|प्लीज|प्लीज़";
const MESSAGES = "(?:whatsapp |whats app )?(?:messages?|msgs?|massages?|mesages?|sms|texts?|reminders?)";
const ME = "(?: to)? (?:me|us|this number|my number|here)";
const AGAIN = "(?: (?:now|again|anymore|any more|on whatsapp))*";
const SUCH = "(?: (?:any|more|the|these|this|such|your|all|me))*";
const NOUN = "(?:whatsapp|messages?|msgs?|massages?|mesages?|sms|reminders?|sandesh)";
const FOR_ME = "(?:(?:mujhe|muje|mujhko|mereko|humko|hume|hame|hamein|aap|ab|abse|yeh?|aise|koi|aur|is number (?:par|pe)) )*";
const SEND_OR_DO =
  "(?:bhejo|bhej|bhejiye|bhejiyega|bhejna|bheje|bhejen|bhejein|karo|kar|kariye|kariyega|kare|karen|karein|karna|kijiye|kijiyega|do|dena)";
const END =
  "(?:karo|kar do|kardo|kar de|karde|kar den|kariye|kare|karen|karein|kijiye|kar dijiye|kar dijiyega|kar dena|karna)";
const HINDI_NOUN = "(?:मैसेज|मेसेज|मेसिज|मैसेजेस|संदेश|सन्देश|संदेशे|एसएमएस|रिमाइंडर|व्हाट्सएप|व्हाट्सऐप|वॉट्सऐप)";
const HINDI_FOR_ME = "(?:(?:मुझे|मुझको|हमें|हमको|आप|अब|अबसे|ये|यह|ऐसे|कोई|और|इस नंबर पर) )*";
const HINDI_SEND = "(?:भेजो|भेजे|भेजें|भेजिए|भेजिये|भेजना|भेजिएगा|करो|करे|करें|कीजिए|कीजिये|करिए|करना|दो)";
const HINDI_END = "(?:करो|करे|करें|कीजिए|कीजिये|करिए|कर दो|कर दें|कर दीजिए|कर दीजिये|कर देना|करना)";

const STOP = new RegExp(`^(?:${[
  `stop+(?: it| this| that| all)?(?: sending| texting| messaging)?(?:${ME})?${SUCH}(?: ${MESSAGES})?(?:${ME})?${AGAIN}`,
  `(?:do not|dont|don t|never) (?:message|msg|text|disturb|spam)(?: me| us| here| this number)?${AGAIN}`,
  `(?:do not|dont|don t|never) send(?: me| us)?${SUCH} ${MESSAGES}(?:${ME})?${AGAIN}`,
  `(?:i )?(?:do not|dont|don t) want${SUCH} ${MESSAGES}${AGAIN}`,
  `no more ${MESSAGES}`,
  "(?:un ?subscribe|opt ?out)(?: me| us)?",
  "remove (?:me|my number)(?: from (?:the|this|your) list)?",
  `${FOR_ME}${NOUN} ${FOR_ME}(?:mat|na) ${SEND_OR_DO}`,
  `${FOR_ME}(?:mat|na) (?:bhejo|bhejiye|bhejna|bheje|karo) ${NOUN}`,
  `${FOR_ME}(?:${NOUN} )?(?:bhejna |karna )?bandh? ${END}`,
  `${FOR_ME}${NOUN} (?:nahi|nahin|nai) chahiye`,
  "स्टॉप",
  `${HINDI_FOR_ME}${HINDI_NOUN} ${HINDI_FOR_ME}(?:मत|न|ना) ${HINDI_SEND}`,
  `${HINDI_FOR_ME}(?:${HINDI_NOUN} )?(?:भेजना |करना )?बंद ${HINDI_END}`,
  `${HINDI_FOR_ME}${HINDI_NOUN} नहीं चाहिए`
].join("|")})$`, "u");
const START = /^(start|unstop|subscribe)$/;

// Any of these in a short message can mean "stop". Better one question too many.
const LIKE_STOP = new RegExp(
  "\\bstop|unsubscribe|opt ?out|\\b(?:do not|dont|don t|never|no more) (?:message|msg|text|send|contact|disturb|want)|" +
  `\\bbandh? ${END}|\\b(?:mat|na) (?:bhej|kar)|${NOUN} (?:nahi|nahin|nai)\\b|` +
  `स्टॉप|बंद ${HINDI_END}|मत (?:भेज|कर)|${HINDI_NOUN} नहीं`,
  "u"
);
const SHORT = 100;
// No request to stop is longer, and long texts would take these patterns too long.
const LONGEST_REQUEST = 200;

function inPlainWords(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’‘`]/g, "")
    // Marks, emojis and line breaks. \p{M} belongs to the letters in Hindi.
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Whether a message only says that messages must stop, or may start again. Null
 * for everything else: "Stop by at 5" is not a request to stop messages.
 */
export function permissionIn(text: string): boolean | null {
  if (text.length > LONGEST_REQUEST) return null;
  const plain = inPlainWords(text);
  const request = plain
    .replace(new RegExp(`^(?:(?:${POLITE}) )+`, "u"), "")
    .replace(new RegExp(`(?: (?:${POLITE}))+$`, "u"), "");
  if (STOP.test(request)) return false;
  return START.test(plain) ? true : null;
}

/** Whether a short message may ask for messages to stop, in words that are not certain. The agent has to decide. */
export function mayMeanStop(text: string): boolean {
  return text.length <= SHORT && permissionIn(text) === null && LIKE_STOP.test(inPlainWords(text));
}

export type Permission = { allowed: boolean; source: string; note: string | null; recorded_at: string };

export const PERMISSION_SOURCES: Record<string, string> = {
  in_person: "In person",
  phone_call: "On a call",
  form: "On a form",
  other: "Another way",
  client_message: "In a WhatsApp message"
};

/** Why WhatsApp templates and reminders must not go to this client. Null when they may. */
export function whyNotAllowed(permission: { allowed: boolean } | null | undefined): string | null {
  if (!permission) return "It is not recorded that this client agreed to WhatsApp messages. WhatsApp requires that.";
  return permission.allowed ? null : "This client asked not to be messaged.";
}

/** The name to show for a conversation. */
export function contactName(talk: {
  client_name: string | null;
  contact_name: string | null;
  contact_phone: string | null;
}): string {
  return talk.client_name ?? talk.contact_name ?? talk.contact_phone ?? "Unknown contact";
}

/** What a message says in a list, where a file has no text of its own. */
export function previewText(kind: string, body: string): string {
  if (body) return body;
  const names: Record<string, string> = { image: "Picture", audio: "Voice message", document: "Document" };
  return names[kind] ?? "Message";
}
