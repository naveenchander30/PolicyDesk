"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { errorMessage } from "@policydesk/shared/errors";
import { linkClient } from "./message.queries";
import type { ClientOption } from "./message.types";

type ClientChoiceProps = {
  conversationId: string;
  options: ClientOption[];
  /** The client it is linked to by hand, which can be undone. */
  linkedTo?: string;
};

/** Links a conversation to a client the agent chooses, or undoes that. */
export function ClientChoice({ conversationId, options, linkedTo }: ClientChoiceProps) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const [chosen, setChosen] = useState("");
  const [error, setError] = useState<string | null>(null);

  const link = (clientId: string | null) =>
    startSaving(async () => {
      setError(null);
      try {
        await linkClient(conversationId, clientId, linkedTo ?? null);
        router.refresh();
      } catch (error) {
        setError(errorMessage(error));
      }
    });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    link(chosen);
  }

  return (
    <>
      {options.length > 0 && (
        <form method="post" onSubmit={handleSubmit}>
          <label>
            <span>Client</span>
            <select value={chosen} onChange={(e) => setChosen(e.target.value)} disabled={isSaving} required>
              <option value="">Choose</option>
              {options.map(({ id, name, phone }) => <option key={id} value={id}>{name}, {phone}</option>)}
            </select>
          </label>
          <div className="form-actions">
            <button type="submit" disabled={isSaving || !chosen}>{isSaving ? "Saving..." : "Link to client"}</button>
          </div>
        </form>
      )}
      {linkedTo && (
        <button type="button" className="quiet-button" onClick={() => link(null)} disabled={isSaving}>
          Undo this link
        </button>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </>
  );
}
