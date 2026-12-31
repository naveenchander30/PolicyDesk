import type { MessageStatus } from "@/lib/messages/message-rules";

const TICK = "M1.5 6.5l3 3 6-7";
const DRAWINGS: Partial<Record<MessageStatus, string>> = {
  pending: "M8.5 1a5 5 0 1 1 0 10a5 5 0 1 1 0-10zM8.5 3.2V6l2 1.3",
  sent: TICK,
  delivered: `${TICK}M7.5 9.2l.3.3 6-7`,
  read: `${TICK}M7.5 9.2l.3.3 6-7`
};

/** One tick for sent, two for delivered, two in blue for read, as in WhatsApp. Anything else is said in words. */
export function Ticks({ status, text }: { status: MessageStatus; text: string }) {
  const drawing = DRAWINGS[status];
  if (!drawing) return <span> · {text}</span>;
  return (
    <span className={`ticks is-${status}`} title={text}>
      <svg viewBox="0 0 16 12" aria-hidden="true"><path d={drawing} /></svg>
      <span className="visually-hidden"> · {text}</span>
    </span>
  );
}
