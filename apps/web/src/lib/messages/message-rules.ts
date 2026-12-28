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

export function statusText({ status, sent_at }: { status: MessageStatus; sent_at: string }, now: Date = new Date()): string {
  const isStuck = status === "pending" && now.getTime() - Date.parse(sent_at) > PENDING_FOR_MS;
  return STATUS_TEXT[isStuck ? "unsure" : status];
}

const STOP = /^(please )?(stop|unsubscribe|stop messages|stop messaging|do not message( me)?|don'?t message( me)?|band karo|बंद करो|बंद करें|बंद कीजिए)( please)?$/;
const START = /^(start|unstop|subscribe)$/;

/**
 * Whether a message only says that messages must stop, or may start again. Null
 * for everything else: "Stop by at 5" is not a request to stop messages.
 */
export function permissionIn(text: string): boolean | null {
  const plain = text.toLowerCase().replace(/[.!,"'“”]+/g, (mark) => (mark === "'" ? "'" : "")).replace(/\s+/g, " ").trim();
  if (STOP.test(plain)) return false;
  return START.test(plain) ? true : null;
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
