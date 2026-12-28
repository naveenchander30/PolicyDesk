"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { askServer, NoAnswer } from "@/lib/api";
import type { ReplyAnswer } from "@/lib/messages/reply";

export type Content = { text: string } | { template: { name: string; language: string; values: string[] } };

/**
 * Sends a message once, however often the button is pressed. A message keeps its
 * id until its result is known, and the server sends an id only once.
 */
export function useSendMessage(conversationId: string) {
  const router = useRouter();
  const [isSending, startSending] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const waiting = useRef<{ id: string; content: string } | null>(null);

  function send(content: Content, onSent: () => void) {
    startSending(async () => {
      setError(null);
      const key = JSON.stringify(content);
      if (waiting.current?.content !== key) waiting.current = { id: crypto.randomUUID(), content: key };

      try {
        const answer = await askServer<Exclude<ReplyAnswer, { refused: string }>>("/api/messages/send", "POST", {
          id: waiting.current.id,
          conversationId,
          ...content
        });
        waiting.current = null;
        if (answer.status === "failed") setError(answer.problem ?? "Not sent.");
        else onSent();
      } catch (error) {
        if (error instanceof NoAnswer) {
          setError(`${error.message} The message may have been sent. Press Send again: it goes out only once.`);
        } else {
          waiting.current = null;
          setError((error as Error).message);
        }
      }
      router.refresh();
    });
  }

  return { send, isSending, error };
}
