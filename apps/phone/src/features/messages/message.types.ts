import type { MessageStatus } from "@policydesk/shared/chat";

/** One row of conversation_overview. */
export type Conversation = {
  id: string;
  contact_phone: string | null;
  contact_name: string | null;
  last_message_at: string | null;
  last_message_text: string | null;
  last_message_direction: string | null;
  last_inbound_at: string | null;
  last_inbound_to: string | null;
  unread_count: number;
  client_id: string | null;
  client_name: string | null;
};

export type Message = {
  id: string;
  direction: "in" | "out" | "note";
  kind: string;
  body: string;
  status: MessageStatus;
  problem: string | null;
  media_id: string | null;
  media_type: string | null;
  media_name: string | null;
  sent_at: string;
};

export type Content = { text: string } | { template: { name: string; language: string; values: string[] } };
