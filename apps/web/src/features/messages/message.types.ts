import type { MessageStatus, Permission } from "@/lib/messages/message-rules";
import type { PolicyFacts } from "@policydesk/shared/rosette";
import type { PaymentToMention } from "@policydesk/shared/own-message";
import type { Payment } from "@/features/payments/payment.types";

/** One row of conversation_overview. */
export type Conversation = {
  id: string;
  contact_phone: string | null;
  contact_user_id: string | null;
  contact_name: string | null;
  last_message_at: string | null;
  last_message_text: string | null;
  last_message_direction: string | null;
  last_inbound_at: string | null;
  last_inbound_to: string | null;
  unread_count: number;
  needs_reply: boolean;
  is_linked: boolean;
  client_id: string | null;
  client_name: string | null;
  client_matches: number;
};

export type Message = {
  id: string;
  direction: "in" | "out" | "note";
  sent_from: "connection" | "own_whatsapp";
  kind: "text" | "template" | "image" | "audio" | "document" | "other";
  body: string;
  status: MessageStatus;
  problem: string | null;
  media_id: string | null;
  media_type: string | null;
  media_name: string | null;
  sent_at: string;
};

export type ClientOption = { id: string; name: string; phone: string };

/** The client beside a chat. */
export type ChatClient = ClientOption & {
  permission: Permission | null;
  policies: { id: string; name: string; typeName: string; facts: PolicyFacts }[];
  payments: (PaymentToMention & {
    policyId: string;
    isOverdue: boolean;
    /** As it is stored, for marking it as paid. */
    payment: Payment;
  })[];
};
