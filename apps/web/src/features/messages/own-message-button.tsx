"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { errorMessage } from "@policydesk/shared/errors";
import { ownMessageText, ownWhatsAppLink, type PaymentToMention } from "@/lib/messages/own-message";
import { LONGEST_TEXT } from "@/lib/messages/message-rules";
import { whatsAppNumber } from "@/lib/phone";
import { hasStopped } from "./message.queries";
import { useOwnMessage } from "./use-own-message";

export type OwnMessageButtonProps = {
  client: { id: string; name: string; phone: string };
  /** The payments to mention. A sent message pauses their reminders. */
  payments: PaymentToMention[];
  /** The ready text, when it is not about the payments. */
  text?: string;
  /** Something to know before it is sent, such as whose payments it names. */
  note?: string;
  /** Says only "Message", for lists that have this button in every row. */
  isShort?: boolean;
};

/** "Message on WhatsApp": a ready text that opens in the agent's own WhatsApp. */
export function OwnMessageButton({ client, payments, text: readyText, note, isShort }: OwnMessageButtonProps) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [text, setText] = useState("");
  const [permission, setPermission] = useState<"checking" | "stopped" | "fine" | { problem: string }>("checking");
  const { step, error, isSaving, opened, answer, reset } = useOwnMessage();
  const phone = whatsAppNumber(client.phone);

  async function open() {
    reset();
    setText(readyText ?? ownMessageText(client.name, payments));
    setPermission("checking");
    dialog.current!.showModal();
    try {
      setPermission((await hasStopped(client.id)) ? "stopped" : "fine");
    } catch (error) {
      setPermission({ problem: errorMessage(error) });
    }
  }

  // Without an answer the question moves to the top of the page.
  const handleClose = () => step === "asking" && router.refresh();

  return (
    <>
      <button type="button" className={isShort ? "quiet-button" : "button-secondary"} onClick={open} aria-label={`Message ${client.name} on WhatsApp`}>
        {isShort ? "Message" : "Message on WhatsApp"}
      </button>

      <dialog ref={dialog} className="own-message" aria-labelledby={titleId} onClose={handleClose}>
        <h2 id={titleId}>Message {client.name}</h2>

        {!phone && <p role="alert">&quot;{client.phone}&quot; is not a number WhatsApp can use. Correct it on the client&apos;s page.</p>}
        {phone && permission === "checking" && <p role="status">Loading...</p>}
        {phone && permission === "stopped" && <p role="alert">{client.name} asked not to be messaged.</p>}
        {phone && typeof permission === "object" && <p role="alert">{permission.problem}</p>}

        {phone && permission === "fine" && step === "writing" && (
          <>
            {note && <p>{note}</p>}
            <label>
              <span>Text for {phone}</span>
              <textarea rows={7} maxLength={LONGEST_TEXT} value={text} onChange={(e) => setText(e.target.value)} />
            </label>
            <p className="field-hint">
              Keep a reminder to the payment. With an offer in it, Indian rules count it as advertising. It opens in your own
              WhatsApp, where you press send.
            </p>
          </>
        )}
        {step === "asking" && <p>Did you send it?</p>}
        {step === "answered" && <p role="status">Noted.</p>}
        {error && <p className="field-error" role="alert">{error}</p>}

        <div className="form-actions">
          {phone && permission === "fine" && step === "writing" && (
            <a
              className="button"
              href={ownWhatsAppLink(phone, text)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => opened({ clientId: client.id, text, paymentIds: payments.map(({ id }) => id) })}
            >
              Open WhatsApp
            </a>
          )}
          {step === "asking" && (
            <>
              <button type="button" onClick={() => answer(true)} disabled={isSaving}>Yes, I sent it</button>
              <button type="button" onClick={() => answer(false)} disabled={isSaving}>No</button>
            </>
          )}
          <button type="button" onClick={() => dialog.current!.close()}>
            {step === "asking" ? "Answer later" : "Close"}
          </button>
        </div>
      </dialog>
    </>
  );
}
