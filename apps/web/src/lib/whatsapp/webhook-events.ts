import { mayMeanStop, permissionIn } from "@/lib/messages/message-rules";
import { cut, isUuid } from "@/lib/text";
import { plainReason } from "./reasons";

/** What the database function receive_channel_events() understands. */
export type ChannelEvent =
  /** Meta checked the address. */
  | { type: "confirmed" }
  /** Something arrived with a wrong signature. */
  | { type: "refused" }
  | {
      type: "message";
      id: string;
      phone: string | null;
      userId: string | null;
      name: string | null;
      at: string;
      direction: "in" | "note";
      kind: "text" | "image" | "audio" | "document" | "other";
      body: string;
      mediaId?: string;
      mediaType?: string;
      mediaName?: string;
      /** Set when the message only says "stop" or "start". */
      allowed: boolean | null;
      /** Set when it may ask for that in other words. The agent is asked. */
      mayMeanStop: boolean;
    }
  | {
      type: "status";
      id: string;
      /** Our own id of the message. */
      ref: string | null;
      userId: string | null;
      status: "sent" | "delivered" | "read" | "failed";
      at: string;
      problem: string | null;
    };

type Json = Record<string, unknown>;

// A delivery comes from Meta, but what a client typed is in it, and Meta adds
// new kinds of messages at any time. So nothing here trusts a type.
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : []);
const inside = (value: unknown, key: string): Json => (isObject(value) && isObject(value[key]) ? value[key] : {});
const text = (value: unknown): string | null =>
  // The database cannot store the character zero.
  typeof value === "string" && value ? value.replaceAll("\0", "").toWellFormed() || null : null;

const shortText = (value: unknown): string | null => cut(text(value) ?? "", 200) || null;

function time(value: unknown): string {
  const seconds = Number(value);
  const isUsable = seconds > 0 && seconds < 1e11;
  return new Date(isUsable ? seconds * 1000 : Date.now()).toISOString();
}

/** Meta leaves out the "+". */
function phone(value: unknown): string | null {
  const digits = text(value)?.replace(/^\+/, "");
  return digits && /^[1-9]\d{6,14}$/.test(digits) ? `+${digits}` : null;
}

/** All news about one phone number in a delivery, oldest first within each part. News about other numbers is left out. */
export function readDelivery(payload: unknown, numberId: string): ChannelEvent[] {
  const events: ChannelEvent[] = [];
  if (!isObject(payload) || payload.object !== "whatsapp_business_account") return events;

  for (const change of list(payload.entry).flatMap((entry) => list(entry.changes))) {
    const value = inside(change, "value");
    if (change.field !== "messages" || inside(value, "metadata").phone_number_id !== numberId) continue;

    const contacts = list(value.contacts);
    events.push(
      ...readEach(list(value.messages), (message) => readMessage(message, contacts)),
      ...readEach(list(value.statuses), readStatus)
    );
  }
  return events;
}

/** One that cannot be read must not keep the others out. */
function readEach(items: Json[], read: (item: Json) => ChannelEvent | null): ChannelEvent[] {
  return items.flatMap((item) => {
    try {
      return read(item) ?? [];
    } catch {
      console.error("One item of a WhatsApp delivery could not be read.");
      return [];
    }
  });
}

function readMessage(message: Json, contacts: Json[]): ChannelEvent | null {
  const id = text(message.id);
  const isNote = message.type === "system";
  // In news about a changed number, "from" is still the old one.
  const userId = text(isNote ? inside(message, "system").previous_user_id : message.from_user_id);
  const number = phone(message.from);
  // Messages in a group would mix up several people in one conversation.
  if (!id || (!number && !userId) || message.group_id) return null;

  const contact = contacts.find(({ user_id, wa_id }) => (userId ? user_id === userId : phone(wa_id) === number));
  const content = readContent(message);
  return {
    type: "message",
    id,
    phone: number,
    userId,
    name: shortText(inside(contact, "profile").name),
    at: time(message.timestamp),
    direction: isNote ? "note" : "in",
    allowed: content.kind === "text" ? permissionIn(content.body) : null,
    mayMeanStop: content.kind === "text" && mayMeanStop(content.body),
    ...content
  };
}

type Content = Pick<Extract<ChannelEvent, { type: "message" }>, "kind" | "body" | "mediaId" | "mediaType" | "mediaName">;

function readContent(message: Json): Content {
  const part = inside(message, String(message.type));
  const other = (body: string): Content => ({ kind: "other", body });

  switch (message.type) {
    case "text":
      return { kind: "text", body: text(part.body) ?? "" };
    case "button":
      return { kind: "text", body: text(part.text) ?? "" };
    case "interactive": {
      const reply = isObject(part.button_reply) ? part.button_reply : inside(part, "list_reply");
      return { kind: "text", body: text(reply.title) ?? "" };
    }
    case "image":
    case "audio":
    case "document":
      return {
        kind: message.type,
        body: text(part.caption) ?? "",
        mediaId: text(part.id) ?? undefined,
        mediaType: text(part.mime_type)?.split(";")[0].trim().toLowerCase(),
        mediaName: shortText(part.filename) ?? undefined
      };
    case "reaction":
      return other(text(part.emoji) ? `Reacted with ${text(part.emoji)}` : "Took back a reaction");
    case "location": {
      const place = [text(part.name), text(part.address)].filter(Boolean).join(", ");
      return other(`Location: ${place || `${Number(part.latitude)}, ${Number(part.longitude)}`}`);
    }
    case "contacts": {
      const names = list(message.contacts).map((contact) => {
        const numbers = list(contact.phones).map(({ phone: number }) => text(number));
        return [text(inside(contact, "name").formatted_name), ...numbers].filter(Boolean).join(" ");
      });
      return other(`Contact: ${names.join(", ")}`);
    }
    case "system":
      return other(text(part.body) ?? "WhatsApp changed something about this contact.");
    case "video":
    case "sticker":
      return other(`Sent a ${message.type}, which PolicyDesk cannot show.`);
    default:
      return other("Sent something that PolicyDesk cannot show. Ask the client to write it as text.");
  }
}

function readStatus(status: Json): ChannelEvent | null {
  const id = text(status.id);
  // "played" means that a voice message was heard, so it was read.
  const step = status.status === "played" ? "read" : status.status;
  if (!id || (step !== "sent" && step !== "delivered" && step !== "read" && step !== "failed")) return null;

  const [error] = list(status.errors);
  const details = text(inside(error, "error_data").details) ?? text(error?.message) ?? undefined;
  return {
    type: "status",
    id,
    ref: isUuid(status.biz_opaque_callback_data) ? status.biz_opaque_callback_data : null,
    userId: text(status.recipient_user_id),
    status: step,
    at: time(status.timestamp),
    problem: step === "failed" ? plainReason(typeof error?.code === "number" ? error.code : undefined, details) : null
  };
}
