"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { askServer } from "@/lib/api";
import { errorMessage } from "@policydesk/shared/errors";
import type { OpenQuestion } from "@/lib/messages/own-message.server";

/** Asks what only the agent can say: whether a message was sent, and what a client meant. */
export function OpenQuestions({ questions }: { questions: OpenQuestion[] }) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (questions.length === 0) return null;

  function answer({ id, about }: OpenQuestion, yes: boolean) {
    startSaving(async () => {
      setError(null);
      try {
        if (about === "sent") await askServer("/api/messages/own", "PATCH", { id, sent: yes });
        else await askServer("/api/messages/stop", "PATCH", { id, stop: yes });
        router.refresh();
      } catch (error) {
        setError(`Your answer was not saved. ${errorMessage(error)}`);
      }
    });
  }

  return (
    <section className="open-questions" aria-label="Questions about messages">
      {error && <p className="field-error" role="alert">{error}</p>}
      <ul>
        {questions.map((question) => (
          <li key={question.id}>
            <p>
              {question.about === "sent" ? (
                <>Did you send the WhatsApp message to <strong>{question.name}</strong>?</>
              ) : (
                <>Does <strong>{question.name}</strong> want no more WhatsApp messages? They wrote:</>
              )}
              <span className="open-question-text">{question.text}</span>
            </p>
            <div className="form-actions">
              <button type="button" onClick={() => answer(question, true)} disabled={isSaving}>
                {question.about === "sent" ? "Yes, I sent it" : "Yes, stop messages"}
              </button>
              <button type="button" onClick={() => answer(question, false)} disabled={isSaving}>No</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
