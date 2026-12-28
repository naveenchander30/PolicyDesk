"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { askServer } from "@/lib/api";
import { errorMessage } from "@policydesk/shared/errors";

/** Opens the chat with a client on the connected number. */
export function StartChatButton({ clientId }: { clientId: string }) {
  const router = useRouter();
  const [isOpening, startOpening] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const open = () =>
    startOpening(async () => {
      setError(null);
      try {
        const { id } = await askServer<{ id: string }>("/api/messages/conversations", "POST", { clientId });
        router.push(`/messages/${id}`);
      } catch (error) {
        setError(errorMessage(error));
      }
    });

  return (
    <>
      <button type="button" className="button-secondary" onClick={open} disabled={isOpening}>
        {isOpening ? "Opening..." : "Open chat"}
      </button>
      {error && <p className="field-error" role="alert">{error}</p>}
    </>
  );
}
