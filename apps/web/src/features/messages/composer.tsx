"use client";

import { type FormEvent, useEffect, useState } from "react";
import { LONGEST_TEXT, timeLeft } from "@/lib/messages/message-rules";
import { TemplateForm } from "./template-form";
import { useSendMessage } from "./use-send-message";

export type ComposerProps = {
  conversationId: string;
  /** Until when WhatsApp accepts a free text, or null when it does not. */
  freeUntil: string | null;
  /** The time on the server, so that both sides first show the same. */
  now: string;
  /** Why no template can be sent, or null when it can. */
  noTemplateReason: string | null;
  /** Proposals for the gaps of a template, in order: the client's name, the open payments. */
  proposals: string[];
};

export function Composer({ conversationId, freeUntil, now, noTemplateReason, proposals }: ComposerProps) {
  const time = useTime(now);
  const { send, isSending, error } = useSendMessage(conversationId);
  const [text, setText] = useState("");
  const isOpen = freeUntil !== null && new Date(freeUntil) > time;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (text.trim()) send({ text: text.trim() }, () => setText(""));
  }

  return (
    <div className="composer">
      {isOpen ? (
        <form method="post" onSubmit={handleSubmit}>
          <label>
            <span>Message</span>
            <textarea rows={3} maxLength={LONGEST_TEXT} value={text} onChange={(e) => setText(e.target.value)} disabled={isSending} />
          </label>
          <p className="field-hint">You can write freely for another {timeLeft(new Date(freeUntil), time)}. A new message from the client starts 24 hours again.</p>
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button type="submit" disabled={isSending || !text.trim()}>{isSending ? "Sending..." : "Send"}</button>
          </div>
        </form>
      ) : (
        <>
          <p>
            WhatsApp allows free text only within 24 hours of the client&apos;s last message. Until the client writes again, you
            can send an approved template.
          </p>
          {noTemplateReason ? (
            <p role="note">{noTemplateReason}</p>
          ) : (
            <TemplateForm conversationId={conversationId} proposals={proposals} />
          )}
        </>
      )}
    </div>
  );
}

function useTime(start: string): Date {
  const [time, setTime] = useState(() => new Date(start));
  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return time;
}
