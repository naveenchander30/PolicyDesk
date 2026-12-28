"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { askServer } from "@/lib/api";
import { errorMessage } from "@policydesk/shared/errors";
import type { OwnMessage } from "@/lib/messages/own-message.server";

/**
 * Follows one message in the agent's own WhatsApp: "writing", then "asking"
 * once WhatsApp was opened, then "answered".
 */
export function useOwnMessage() {
  const router = useRouter();
  const [step, setStep] = useState<"writing" | "asking" | "answered">("writing");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();
  const recorded = useRef<{ message: OwnMessage; done: Promise<boolean> } | null>(null);

  const record = (message: OwnMessage) =>
    askServer("/api/messages/own", "POST", message).then(() => true, () => false);

  /** Runs while the browser opens WhatsApp, so it must not hold the link up. */
  function opened(facts: Omit<OwnMessage, "id">) {
    const message = { ...facts, id: crypto.randomUUID() };
    recorded.current = { message, done: record(message) };
    setError(null);
    setStep("asking");
  }

  function answer(sent: boolean) {
    const { message, done } = recorded.current!;
    startSaving(async () => {
      setError(null);
      try {
        // Without a connection it could not be written down at first.
        if (!(await done)) await askServer("/api/messages/own", "POST", message);
        await askServer("/api/messages/own", "PATCH", { id: message.id, sent });
        setStep("answered");
        router.refresh();
      } catch (error) {
        setError(`Your answer was not saved. ${errorMessage(error)}`);
      }
    });
  }

  function reset() {
    setStep("writing");
    setError(null);
  }

  return { step, error, isSaving, opened, answer, reset };
}
