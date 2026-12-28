"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { fetchLatestStates, type MessageState } from "./message.queries";
import type { Message } from "./message.types";

/** Changes whenever something happens in the open conversation. */
export const ChatVersion = createContext<string | null>(null);

/** The messages as they were loaded, with what has become of them since. */
export function useMessageStates(conversationId: string, loaded: Message[]): Message[] {
  const version = useContext(ChatVersion);
  const [news, setNews] = useState<{ since: Message[]; states: Map<string, MessageState> } | null>(null);

  useEffect(() => {
    if (!version) return;
    let isOver = false;
    fetchLatestStates(conversationId)
      .then((states) => {
        if (!isOver) setNews({ since: loaded, states: new Map(states.map((state) => [state.id, state])) });
      })
      // The next change tries again.
      .catch(() => {});
    return () => { isOver = true; };
  }, [conversationId, version, loaded]);

  // News from before the messages were loaded again says nothing new.
  if (news?.since !== loaded) return loaded;
  return loaded.map((message) => ({ ...message, ...news.states.get(message.id) }));
}
