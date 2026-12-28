"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { OwnMessageButton } from "@/features/messages/own-message-button";
import { PermissionForm } from "@/features/messages/permission-form";
import { listPayments } from "@/lib/messages/own-message";
import type { LeftOutClient, Reminder } from "@/lib/reminders/reminder-rules";
import type { ReminderRun } from "@/lib/reminders/send-reminders";

type ReminderPanelProps = {
  due: Omit<Reminder, "payments">[];
  leftOut: LeftOutClient[];
  /** Why the lists above could not be loaded. */
  loadError?: string;
  /** Whether the agent has connected a WhatsApp Business number. */
  isConnected: boolean;
};

// The server carries on when its answer gets lost on the way back.
const NO_ANSWER = "Some reminders may have gone out. You can send again: nobody gets a second message.";

export function ReminderPanel({ due, leftOut, loadError, isConnected }: ReminderPanelProps) {
  const router = useRouter();
  const [isSending, setIsSending] = useState(false);
  const [isReloading, startReload] = useTransition();
  const [run, setRun] = useState<ReminderRun | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const needPermission = leftOut.filter((client) => client.needsPermission);
  const others = leftOut.filter((client) => !client.needsPermission);

  function reload() {
    startReload(() => router.refresh());
  }

  async function handleSend() {
    setIsSending(true);
    setRun(null);
    setSendError(null);
    try {
      const response = await fetch("/api/reminders/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientIds: due.map((reminder) => reminder.clientId) })
      });
      const body = await response.json().catch(() => null);
      if (response.ok && body) {
        setRun(body);
        reload();
      } else {
        setSendError(body?.error ?? `The server did not answer. ${NO_ANSWER}`);
      }
    } catch {
      setSendError(`The connection was lost. ${NO_ANSWER}`);
    } finally {
      setIsSending(false);
    }
  }

  return (
    <section className="reminder-card" aria-labelledby="reminder-heading">
      <h2 id="reminder-heading">Payment reminders</h2>
      <p>
        One WhatsApp message per client with a payment that is overdue or due in the next 7 days.
        Clients reminded in the last 3 days are left out.
      </p>

      {loadError && (
        <>
          <p className="reminder-error" role="alert">
            Could not work out who needs a reminder. {loadError}
          </p>
          <button type="button" onClick={reload} disabled={isReloading}>
            {isReloading ? "Trying again..." : "Try again"}
          </button>
        </>
      )}

      {!loadError && due.length === 0 && leftOut.length === 0 && (
        <p>Nobody needs a reminder right now.</p>
      )}

      {due.length > 0 && (
        <ul className="reminder-list">
          {due.map(({ clientId, clientName, phone, text, mentions }) => (
            <li key={clientId}>
              <Link href={`/clients/${clientId}`}>{clientName}</Link> {phone}
              <br />
              {text}
              <OwnMessageButton client={{ id: clientId, name: clientName, phone }} payments={mentions} />
            </li>
          ))}
        </ul>
      )}

      {!isConnected && due.length > 0 && (
        <p>
          To send them all at once, <Link href="/settings">connect a WhatsApp Business number</Link>. Until then, message each
          client from your own WhatsApp.
        </p>
      )}

      {isConnected && due.length > 0 && (
        <button type="button" onClick={handleSend} disabled={isSending || isReloading}>
          {isSending ? "Sending..." : `Send ${count(due.length, "reminder")}`}
        </button>
      )}

      <div className="reminder-result" role="status">
        {sendError && <p className="reminder-error">{sendError}</p>}
        {run && <RunResult run={run} />}
      </div>

      {needPermission.length > 0 && (
        <>
          <h3>Permission not recorded</h3>
          <p>These clients are due a reminder. WhatsApp requires that they agreed to it first.</p>
          <ul className="reminder-list">
            {needPermission.map(({ clientId, clientName, needsPermission }) => (
              <li key={clientId}>
                <Link href={`/clients/${clientId}`}>{clientName}</Link> {needsPermission!.phone}
                <br />
                {listPayments(needsPermission!.mentions)}
                <OwnMessageButton
                  client={{ id: clientId, name: clientName, phone: needsPermission!.phone }}
                  payments={needsPermission!.mentions}
                />
              </li>
            ))}
          </ul>
          <details>
            <summary>All of them have agreed</summary>
            <PermissionForm
              clientIds={needPermission.map(({ clientId }) => clientId)}
              label={`Record permission for ${count(needPermission.length, "client")}`}
            />
          </details>
        </>
      )}

      {others.length > 0 && (
        <>
          <h3>Cannot be messaged</h3>
          <ul className="reminder-list">
            {others.map(({ clientId, clientName, reason }) => (
              <li key={clientId}>
                <Link href={`/clients/${clientId}`}>{clientName}</Link>
                <br />
                {reason}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function RunResult({ run: { sent, failed, skipped } }: { run: ReminderRun }) {
  return (
    <>
      {sent > 0 && <p>Sent {count(sent, "reminder")}.</p>}
      {sent === 0 && failed.length === 0 && <p>Nothing was sent.</p>}
      {skipped > 0 && (
        <p>{count(skipped, "client")} skipped: no longer due a reminder, or already sent one.</p>
      )}
      {failed.length > 0 && (
        <>
          <p className="reminder-error">{count(failed.length, "reminder")} could not be sent:</p>
          <ul className="reminder-list">
            {failed.map(({ clientName, reason }, i) => (
              <li key={i}>
                <strong>{clientName}</strong>
                <br />
                {reason}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function count(number: number, noun: string) {
  return `${number} ${noun}${number === 1 ? "" : "s"}`;
}
