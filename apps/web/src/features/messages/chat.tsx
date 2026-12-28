import Link from "next/link";
import { contactName } from "@/lib/messages/message-rules";
import { ChatEffects, DeleteConversation } from "./chat-effects";
import { ChatMessages } from "./chat-messages";
import { Composer, type ComposerProps } from "./composer";
import { ContactPanel } from "./contact-panel";
import type { ChatClient, ClientOption, Conversation, Message } from "./message.types";

export type ChatProps = {
  talk: Conversation;
  messages: Message[];
  total: number;
  client: ChatClient | null;
  options: ClientOption[];
  /** Left out when no number is connected. */
  composer: Omit<ComposerProps, "conversationId"> | null;
  backHref: string;
  earlierHref: string;
};

export function Chat({ talk, messages, total, client, options, composer, backHref, earlierHref }: ChatProps) {
  const name = contactName(talk);

  return (
    <>
      <section className="chat" aria-labelledby="chat-name">
        <Link href={backHref} className="back-link chat-back">&larr; Back to Messages</Link>
        <h2 id="chat-name">{client ? <Link href={`/clients/${client.id}`}>{name}</Link> : name}</h2>

        <div className="chat-scroll" tabIndex={0} role="region" aria-label={`Messages with ${name}`}>
          {messages.length < total && <Link href={earlierHref}>Show earlier messages</Link>}
          <ChatMessages conversationId={talk.id} messages={messages} />
          <ChatEffects conversationId={talk.id} unread={talk.unread_count} newestId={messages.at(-1)?.id} />
        </div>

        {composer ? (
          // A new key starts an empty text for every conversation.
          <Composer key={talk.id} conversationId={talk.id} {...composer} />
        ) : (
          <p>To write from here, <Link href="/settings">connect a WhatsApp Business number in Settings</Link>.</p>
        )}
      </section>

      <aside className="chat-side" aria-label="Client">
        <h2>Client</h2>
        <ContactPanel talk={talk} client={client} options={options} />
        <DeleteConversation conversationId={talk.id} name={name} />
      </aside>
    </>
  );
}
