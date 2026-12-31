"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/toast-context";
import { answerOf } from "@/lib/api";
import { stopNotificationsElsewhere } from "./this-device";

type Account = { id: string; email: string };

/** The Google accounts that open this account in PolicyDesk. Nobody else gets in with Google. */
export function GoogleAccounts({ accounts, problem }: { accounts: Account[]; problem: string | null }) {
  const router = useRouter();
  const { addToast } = useToast();
  const [error, setError] = useState(problem);
  const [isBusy, setIsBusy] = useState(false);

  async function connect() {
    setIsBusy(true);
    setError(null);
    const { answer, error } = await answerOf<{ url: string }>("/api/auth/google", "POST", {});
    if (!error && answer.url) return window.location.assign(answer.url);
    setError(error ?? "Google could not be opened. Try again.");
    setIsBusy(false);
  }

  async function remove({ id, email }: Account) {
    setIsBusy(true);
    setError(null);
    const { answer, error } = await answerOf<{ othersSignedOut: boolean }>("/api/auth/google", "DELETE", { id });
    setIsBusy(false);
    if (error) return setError(error);
    if (answer.othersSignedOut) await stopNotificationsElsewhere();
    addToast(
      answer.othersSignedOut ? `${email} is removed. Other devices are signed out within an hour.` : `${email} is removed, but other devices may still be signed in.`,
      answer.othersSignedOut ? "success" : "error"
    );
    router.refresh();
  }

  return (
    <div className="google-accounts">
      {accounts.length > 0 && (
        <ul>
          {accounts.map((account) => (
            <li key={account.id}>
              <span>{account.email}</span>
              {accounts.length > 1 && (
                <button type="button" className="button-secondary" disabled={isBusy} aria-label={`Remove ${account.email}`} onClick={() => remove(account)}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" disabled={isBusy} onClick={connect}>{accounts.length > 0 ? "Connect another Google account" : "Connect a Google account"}</button>
      </div>
    </div>
  );
}
