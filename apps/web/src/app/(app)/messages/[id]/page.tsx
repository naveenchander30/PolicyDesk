import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchClients } from "@/features/clients/client.queries.server";
import { Chat } from "@/features/messages/chat";
import { ConnectionNotice } from "@/features/messages/connection-notice";
import { ConversationList, filterQuery, readFilter } from "@/features/messages/conversation-list";
import {
  fetchChatClient,
  fetchConversation,
  fetchConversations,
  fetchMessages
} from "@/features/messages/message.queries.server";
import type { ChatClient, ClientOption, Conversation } from "@/features/messages/message.types";
import { freeTextUntil, whyNotAllowed } from "@/lib/messages/message-rules";
import { listPayments } from "@policydesk/shared/own-message";
import { whatsAppNumber } from "@/lib/phone";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { type Connection, fetchCheckedConnection } from "@/lib/whatsapp/connection";

const MESSAGES_AT_ONCE = 100;

export const metadata: Metadata = { title: "Messages" };

export default async function ConversationPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const filter = readFilter(query);
  // The data API gives at most 1,000 rows at a time.
  const messageLimit = Math.min(Math.max(Math.trunc(Number(query.messages)) || 0, MESSAGES_AT_ONCE), 1000);

  const talk = await fetchConversation(id);
  if (!talk) notFound();

  const [connection, list, history, client, options] = await Promise.all([
    fetchCheckedConnection(await createServerSupabaseClient()),
    fetchConversations(filter),
    fetchMessages(id, messageLimit),
    talk.client_id ? fetchChatClient(talk.client_id, talk.id) : null,
    talk.client_id ? [] : clientOptions(talk)
  ]);

  const earlier = new URLSearchParams(filterQuery(filter));
  earlier.set("messages", String(messageLimit + MESSAGES_AT_ONCE));

  return (
    <div className="messages-page">
      <h1 className="visually-hidden">Messages</h1>
      <ConnectionNotice connection={connection} />
      <div className="messages-layout has-chat">
        <ConversationList {...list} filter={filter} currentId={id} />
        <Chat
          talk={talk}
          {...history}
          client={client}
          options={options}
          composer={connection && composerFacts(talk, client, connection)}
          backHref={`/messages${filterQuery(filter)}`}
          earlierHref={`/messages/${id}?${earlier}`}
        />
      </div>
    </div>
  );
}

/** With several clients on one number only those are offered, otherwise all. */
async function clientOptions(talk: Conversation): Promise<ClientOption[]> {
  const clients = (await fetchClients())
    .map(({ id, name, phone }) => ({ id, name, phone }))
    .sort((a, b) => a.name.localeCompare(b.name, "en-IN"));
  return talk.client_matches > 1
    ? clients.filter(({ phone }) => whatsAppNumber(phone) === talk.contact_phone)
    : clients;
}

function composerFacts(talk: Conversation, client: ChatClient | null, connection: Connection) {
  return {
    freeUntil: freeTextUntil(talk, connection.external_id)?.toISOString() ?? null,
    now: new Date().toISOString(),
    noTemplateReason: client
      ? whyNotAllowed(client.permission)
      : "First choose which client this is, or add them. Then you can send a template.",
    proposals: client ? [client.name, listPayments(client.payments)] : []
  };
}
