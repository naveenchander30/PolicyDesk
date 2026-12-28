"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { askServer } from "@/lib/api";
import { errorMessage } from "@policydesk/shared/errors";
import type { OpenQuestion } from "@/lib/messages/own-message.server";

/** Asks about messages in the agent's own WhatsApp that nobody has answered for yet. */
export function OpenQuestions({ questions }: { questions: OpenQuestion[] }) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (questions.length === 0) return null;

  function answer(id: string, sent: boolean) {
    startSaving(async () => {
      setError(null);
      try {
        await askServer("/api/messages/own", "PATCH", { id, sent });
        router.refresh();
      } catch (error) {
        setError(`Your answer was not saved. ${errorMessage(error)}`);
      }
    });
  }

  return (
    <section className="open-questions" aria-label="Messages in your own WhatsApp">
      {error && <p className="field-error" role="alert">{error}</p>}
      <ul>
        {questions.map(({ id, name, text }) => (
          <li key={id}>
            <p>
              Did you send the WhatsApp message to <strong>{name}</strong>?
              <span className="open-question-text">{text}</span>
            </p>
            <div className="form-actions">
              <button type="button" onClick={() => answer(id, true)} disabled={isSaving}>Yes, I sent it</button>
              <button type="button" onClick={() => answer(id, false)} disabled={isSaving}>No</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
