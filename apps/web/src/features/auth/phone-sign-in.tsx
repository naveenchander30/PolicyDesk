"use client";

import { useState } from "react";
import { answerOf } from "@/lib/api";

export function PhoneSignIn({ challenge }: { challenge: string }) {
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  async function goOn() {
    setIsBusy(true);
    setError(null);
    const { answer, error } = await answerOf<{ url: string }>("/api/auth/google/phone", "POST", { challenge });
    if (!error && answer.url) return window.location.assign(answer.url);
    setError(error ?? "Google could not be opened. Try again.");
    setIsBusy(false);
  }

  return (
    <div className="phone-sign-in">
      <p>Only go on if you have just pressed &quot;Continue with Google&quot; in the PolicyDesk app on this phone. If not, close this page.</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button type="button" disabled={isBusy} onClick={goOn}>Continue with Google</button>
    </div>
  );
}
