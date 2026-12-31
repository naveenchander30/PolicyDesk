// What both apps say about WhatsApp messages. The server checks the rules again before it sends anything.

import { spacedNumber } from "./phone";
import { dayInIndia, formatDate } from "./dates";
import { TEXTS } from "./texts";

const texts = TEXTS.chat;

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

/** By the calendar in India. */
export const isToday = (moment: string, now: Date = new Date()) => dayInIndia(new Date(moment)) === dayInIndia(now);

/** "Today", "Yesterday" or "15 Dec 2026", by the calendar in India. */
export function dayLabel(moment: string, now: Date = new Date()): string {
  const day = dayInIndia(new Date(moment));
  if (day === dayInIndia(now)) return texts.today;
  if (day === dayInIndia(new Date(now.getTime() - 24 * HOUR_MS))) return texts.yesterday;
  return formatDate(day);
}

type StatusFacts = { status: MessageStatus; sent_at: string };

/** Whether nobody knows if this message went out. */
export function isStuck({ status, sent_at }: StatusFacts, now: Date = new Date()): boolean {
  return status === "pending" && now.getTime() - Date.parse(sent_at) > PENDING_FOR_MS;
}

export function statusText(message: StatusFacts, now: Date = new Date()): string {
  return texts.status[isStuck(message, now) ? "unsure" : message.status];
}

/** The name to show for a conversation. */
export function contactName(talk: {
  client_name: string | null;
  contact_name: string | null;
  contact_phone: string | null;
}): string {
  return talk.client_name ?? talk.contact_name ?? talk.contact_phone ?? texts.unknownContact;
}

/** Who a notification is about. Somebody who is no client is easier to place with the number. */
export function senderName(talk: Parameters<typeof contactName>[0]): string {
  const { client_name, contact_name, contact_phone } = talk;
  return !client_name && contact_name && contact_phone ? `${contact_name} (${spacedNumber(contact_phone)})` : contactName(talk);
}

/** "AR" for Asha Rao. A number has no letters, so it gets a sign. */
export function initialsOf(name: string): string {
  const words = name.match(/\p{L}[\p{L}\p{M}]*/gu) ?? [];
  const first = (word: string) => word.match(/^\p{L}\p{M}*/u)![0].toUpperCase();
  if (words.length === 0) return "#";
  return words.length === 1 ? first(words[0]!) : first(words[0]!) + first(words.at(-1)!);
}

/** What a message says in a list, where a file has no text of its own. */
export function previewText(kind: string, body: string): string {
  if (body) return body;
  return texts.kinds[kind as keyof typeof texts.kinds] ?? texts.message;
}

export type Permission = { allowed: boolean; source: string; note: string | null; recorded_at: string };

/** How a client agreed. */
export const PERMISSION_SOURCES: Record<string, string> = texts.permissionSources;

/** Why WhatsApp templates and reminders must not go to this client. Null when they may. */
export function whyNotAllowed(permission: { allowed: boolean } | null | undefined): string | null {
  if (!permission) return texts.noPermission;
  return permission.allowed ? null : texts.askedNotTo;
}

/** Finds names, and numbers however they are spaced. Null when there is nothing to look for. */
export function searchFilter(search: string): string | null {
  // These characters have a meaning in a filter.
  const text = search.replace(/[%_*"\\]/g, " ").trim().slice(0, 100);
  if (!text) return null;
  const parts = [`client_name.ilike."*${text}*"`, `contact_name.ilike."*${text}*"`];
  const digits = /[^\d\s()+.-]/.test(text) ? "" : text.replace(/\D/g, "").slice(-10);
  if (digits) parts.push(`contact_phone.ilike."*${digits}*"`);
  return parts.join(",");
}
