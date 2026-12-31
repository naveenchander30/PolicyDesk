"use client";

import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LONGEST_TEXT, timeLeft } from "@/lib/messages/message-rules";
import { TemplateForm } from "./template-form";
import { Ticks } from "./ticks";
import { useSendMessage } from "./use-send-message";

const DAY_MS = 24 * 60 * 60 * 1000;
/** The id of the place at the end of the chat for a message on its way. */
export const OUTGOING_PLACE = "chat-outgoing";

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
  /** The newest messages in the chat. */
  shownIds: string[];
};

export function Composer({ conversationId, freeUntil, now, noTemplateReason, proposals, shownIds }: ComposerProps) {
  const time = useTime(now);
  const { send, isSending, error } = useSendMessage(conversationId);
  const [text, setText] = useState("");
  // What was typed while a message was on its way that then did not go out. It comes back after that one is sent.
  const [later, setLater] = useState("");
  const [outgoing, setOutgoing] = useState<{ id: string; text: string } | null>(null);
  const isOpen = freeUntil !== null && new Date(freeUntil) > time;

  function submit() {
    const sent = text.trim();
    if (!sent || isSending) return;
    setText(later);
    setLater("");
    const id = send({ text: sent }, () => {}, () => {
      setOutgoing(null);
      setText((typed) => {
        setLater(typed);
        return sent;
      });
    });
    setOutgoing({ id, text: sent });
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submit();
  }

  function handleKeyDown(event: KeyboardEvent) {
    // Enter can also accept a word of a Hindi keyboard, and on a phone it starts a new line, as it does in WhatsApp.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || isTouchScreen()) return;
    event.preventDefault();
    submit();
  }

  return (
    <div className="composer">
      {isOpen ? (
        <form method="post" onSubmit={handleSubmit}>
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="write-row">
            <textarea
              rows={1}
              maxLength={LONGEST_TEXT}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={handleKeyDown}
              aria-label="Message"
              placeholder="Write a message"
            />
            <button type="submit" className="button" aria-label="Send" disabled={isSending || !text.trim()}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4l18 8-18 8 3.5-8zM6.5 12H21" /></svg>
            </button>
          </div>
          <p className="free-time">
            <TimeRing left={(new Date(freeUntil).getTime() - time.getTime()) / DAY_MS} />
            <span>You can write freely for another {timeLeft(new Date(freeUntil), time)}.</span>
          </p>
          {isSending && outgoing && !shownIds.includes(outgoing.id) && <OutgoingMessage text={outgoing.text} />}
        </form>
      ) : (
        <>
          <p>The client has not written in the last 24 hours, so WhatsApp allows only an approved template now.</p>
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

const isTouchScreen = () => window.matchMedia?.("(pointer: coarse)").matches ?? false;

/** Shows a message at the end of the chat before the server has it. */
function OutgoingMessage({ text }: { text: string }) {
  const place = document.getElementById(OUTGOING_PLACE);
  const bubble = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bubble.current?.scrollIntoView({ block: "end" });
  }, []);

  return place && createPortal(
    <div ref={bubble} className="message message-out is-first">
      <div className="bubble">
        <p>{text}</p>
        <p className="message-facts"><Ticks status="pending" text="Sending" /></p>
      </div>
    </div>,
    place
  );
}

/** A ring for the 24 hours. It opens as they run out. What it says is also written next to it. */
function TimeRing({ left }: { left: number }) {
  return (
    <svg className="time-ring" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 2a8 8 0 1 1 0 16a8 8 0 1 1 0-16z" pathLength={1} strokeDasharray={`${Math.min(Math.max(left, 0), 1)} 1`} />
    </svg>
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
