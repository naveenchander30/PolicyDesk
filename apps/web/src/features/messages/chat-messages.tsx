"use client";

import { fileTypeOf } from "@/lib/messages/file-types";
import { dayLabel, isStuck, statusText, timeInIndia } from "@/lib/messages/message-rules";
import type { Message } from "./message.types";
import { Ticks } from "./ticks";
import { useMessageStates } from "./use-message-states";

/** The messages of one conversation, with a line for each new day in India. */
export function ChatMessages({ conversationId, messages: loaded }: { conversationId: string; messages: Message[] }) {
  const messages = useMessageStates(conversationId, loaded);
  if (messages.length === 0) return <p className="quiet">No messages yet.</p>;

  return (
    <ol className="chat-messages" aria-label="Messages">
      {messages.map((message, i) => {
        const day = dayLabel(message.sent_at);
        const isNewDay = i === 0 || day !== dayLabel(messages[i - 1].sent_at);
        const isFirst = isNewDay || message.direction !== messages[i - 1].direction;
        return (
          <li key={message.id} className={`message message-${message.direction}${isFirst ? " is-first" : ""}`}>
            {isNewDay && <p className="day-separator"><i>{day}</i></p>}
            <div className="bubble">
              <span className="visually-hidden">{message.direction === "out" ? "You:" : "Client:"}</span>
              {message.media_id && <ReceivedFile message={message} />}
              {message.body && <p>{message.body}</p>}
              <p className="message-facts">
                <time dateTime={message.sent_at}>{timeInIndia(message.sent_at)}</time>
                {message.direction === "out" && <Ticks status={isStuck(message) ? "unsure" : message.status} text={statusText(message)} />}
              </p>
              {message.direction === "out" && message.problem && <p className="field-error">{message.problem}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function ReceivedFile({ message: { id, kind, media_type, media_name, problem } }: { message: Message }) {
  const type = fileTypeOf(media_type);
  if (problem || !type) {
    return <p>{media_name || "A file"}. {problem ?? "PolicyDesk does not open this kind of file."}</p>;
  }

  const address = `/api/messages/files/${id}`;
  if (kind === "image" && type.isShown) {
    return (
      <a href={address} target="_blank" rel="noreferrer">
        {/* The address needs the agent's sign-in, which Next's image service does not have. */}
        <img src={address} alt="Picture from the client. Opens in full size." loading="lazy" />
      </a>
    );
  }
  if (kind === "audio" && type.isShown) return <audio controls preload="none" src={address} aria-label="Voice message" />;
  return <p><a href={address}>{media_name || "Document"}</a> ({type.extension.toUpperCase()})</p>;
}
