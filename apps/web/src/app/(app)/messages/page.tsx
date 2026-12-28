import type { Metadata } from "next";
import { ConnectionNotice } from "@/features/messages/connection-notice";
import { ConversationList, readFilter } from "@/features/messages/conversation-list";
import { fetchConversations } from "@/features/messages/message.queries.server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchCheckedConnection } from "@/lib/whatsapp/connection";

export const metadata: Metadata = { title: "Messages" };

export default async function MessagesPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filter = readFilter(await searchParams);
  const [connection, list] = await Promise.all([
    fetchCheckedConnection(await createServerSupabaseClient()),
    fetchConversations(filter)
  ]);

  return (
    <div className="messages-page">
      <h1 className="visually-hidden">Messages</h1>
      <ConnectionNotice connection={connection} />
      <div className="messages-layout">
        <ConversationList {...list} filter={filter} />
        <p className="chat-empty">Choose a conversation.</p>
      </div>
    </div>
  );
}
