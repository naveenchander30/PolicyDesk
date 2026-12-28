"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { formatRupees } from "@policydesk/shared/money";
import { Field } from "@/components/field";
import { useToast } from "@/components/toast-context";
import { answerOf } from "@/lib/api";
import type { ClientContents } from "./client-deletion";
import type { Client } from "./client.types";

const count = (number: number, one: string, many = `${one}s`) => `${number.toLocaleString("en-IN")} ${number === 1 ? one : many}`;

/** Everything that goes with a client, in one line each. */
export function contentsInWords(contents: ClientContents): string[] {
  const { policies, payments, unpaid, owed, received, reminders, files } = contents;
  return [
    count(policies, "policy", "policies"),
    count(payments, "payment"),
    files > 0 && `${count(files, "document")}, which the export does not hold`,
    unpaid > 0 && `${formatRupees(owed)} still to be paid, in ${count(unpaid, "payment")}`,
    received > 0 && `The record of ${formatRupees(received)} received`,
    reminders > 0 && `The record of ${count(reminders, "reminder")}`
  ].filter((line): line is string => Boolean(line));
}

/** Deleting a client cannot be undone, so it shows exactly what goes, offers a copy, and asks for the name. */
export function DeleteClient({ client }: { client: Client }) {
  const router = useRouter();
  const { addToast } = useToast();
  const [contents, setContents] = useState<ClientContents | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const path = `/api/clients/${client.id}`;

  async function look() {
    setIsBusy(true);
    const { answer, error } = await answerOf<ClientContents>(path, "GET");
    setIsBusy(false);
    setError(error ?? null);
    if (!error) setContents(answer as ClientContents);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (name.trim().toLowerCase() !== client.name.trim().toLowerCase()) return setError(`Type "${client.name}" to delete this client.`);

    setIsBusy(true);
    const { status, answer, error } = await answerOf<{ contents: ClientContents }>(path, "DELETE", { seen: contents });
    if (!error) {
      addToast(`${client.name} was deleted.`, "success");
      router.push("/clients");
      router.refresh();
      return;
    }
    setIsBusy(false);
    setError(error);
    if (status === 409 && answer.contents) {
      setContents(answer.contents);
      setName("");
    }
  }

  return (
    <section className="delete-client" aria-labelledby="delete-client">
      <h2 id="delete-client">Delete this client</h2>
      {!contents ? (
        <>
          <p>You see first what goes with {client.name}. Nothing is deleted yet.</p>
          {error && <p className="field-error" role="alert">{error}</p>}
          <button className="quiet-button" onClick={look} disabled={isBusy}>{isBusy ? "Looking..." : "See what would be deleted"}</button>
        </>
      ) : (
        <form method="post" onSubmit={handleSubmit} noValidate>
          <p>This goes together with {client.name}, and cannot be undone:</p>
          <ul className="plain-list">
            {contentsInWords(contents).map((line) => <li key={line}>{line}</li>)}
          </ul>
          <p>
            The commission worked out for their payments goes too, but what the insurers paid you stays. Conversations under Messages
            stay. If they asked not to be messaged, PolicyDesk remembers that for their number.
          </p>
          <p>
            <a className="button button-secondary" href={`/api/export?client=${client.id}`} download>Export first</a>
          </p>
          <p className="field-hint">An Excel file with the client, their policies and payments. It does not hold messages, reminders, documents or the changes to payments.</p>
          <Field label={`Type "${client.name}" to delete this client`} error={error}>
            {(ids) => <input {...ids} type="text" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} disabled={isBusy} />}
          </Field>
          <div className="form-actions">
            <button type="submit" disabled={isBusy}>{isBusy ? "Deleting..." : `Delete ${client.name} and everything listed`}</button>
            <button type="button" onClick={() => setContents(null)} disabled={isBusy}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  );
}
