"use client";

import { type FormEvent, useState } from "react";
import type { Connection } from "@/lib/whatsapp/connection";
import { ConnectionState } from "./connection-state";
import { useWhatsAppConnection } from "./use-whatsapp-connection";

export type WhatsAppSettingsProps = {
  /** Without the address part that only the webhook fields below need. */
  connection: Omit<Connection, "webhook_id"> | null;
  webhook: { address: string; verifyToken: string } | null;
  /** Why this server cannot keep a connection. */
  notPossible: string | null;
  isDemo: boolean;
};

export function WhatsAppSettings({ connection, webhook, notPossible, isDemo }: WhatsAppSettingsProps) {
  const { save, test, disconnect, busy, error, check } = useWhatsAppConnection();
  const [isAsking, setIsAsking] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const facts = Object.fromEntries(new FormData(form)) as Record<string, string>;
    // The secrets leave the page as soon as they are saved.
    save(facts, () => form.reset());
  }

  if (notPossible) return <p role="alert">{notPossible}</p>;

  return (
    <>
      {isDemo && <p role="note">Demo mode: PolicyDesk talks to a stand-in on this computer. Nothing reaches WhatsApp.</p>}

      {connection && <ConnectionState connection={connection} />}

      {connection && webhook && (
        <>
          <h3>Address for messages</h3>
          <p>Copy both into your app in Meta&apos;s dashboard, under WhatsApp, Configuration, Webhook. Keep them to yourself.</p>
          <dl className="detail-list settings-facts">
            <dt>Callback URL</dt>
            <dd><code>{webhook.address}</code></dd>
            <dt>Verify token</dt>
            <dd><code>{webhook.verifyToken}</code></dd>
          </dl>
          {!isDemo && !webhook.address.startsWith("https://") && (
            <p role="note">Meta can only reach a public address that starts with https://. This one works on this computer only.</p>
          )}
        </>
      )}

      <h3>{connection ? "Change the connection" : "Connect a number"}</h3>
      {!connection && (
        <p>
          <strong>Before you connect:</strong> a number that is connected this way stops working in the normal WhatsApp and
          WhatsApp Business apps. Use a separate number, not the one you chat with today.
        </p>
      )}
      <form method="post" onSubmit={handleSubmit} autoComplete="off">
        <label>
          <span>Phone number ID</span>
          <input name="numberId" type="text" inputMode="numeric" defaultValue={connection?.external_id} required disabled={!!busy} />
        </label>
        <label>
          <span>WhatsApp Business account ID</span>
          <input name="accountId" type="text" inputMode="numeric" defaultValue={connection?.account_id} required disabled={!!busy} />
        </label>
        <label>
          <span>Access token</span>
          <input name="accessToken" type="password" autoComplete="off" required={!connection} disabled={!!busy} aria-describedby="secrets-hint" />
        </label>
        <label>
          <span>App secret</span>
          <input name="appSecret" type="password" autoComplete="off" required={!connection} disabled={!!busy} aria-describedby="secrets-hint" />
        </label>
        <p id="secrets-hint" className="field-hint">
          {connection
            ? "Both are saved, encrypted, and cannot be shown again. Leave a field empty to keep what is saved."
            : "Both are saved encrypted and never shown again."}
        </p>

        {error && <p className="field-error" role="alert">{error}</p>}
        <div role="status">
          {check && (
            <>
              <p>It works: {[check.name, check.number].filter(Boolean).join(", ")}. Quality: {qualityText(check.quality)}.</p>
              {check.warnings.map((warning) => <p key={warning}>{warning}</p>)}
            </>
          )}
        </div>

        <div className="form-actions">
          <button type="submit" disabled={!!busy}>{busy === "saving" ? "Checking with WhatsApp..." : connection ? "Save changes" : "Connect"}</button>
          {connection && (
            <button type="button" onClick={test} disabled={!!busy}>{busy === "testing" ? "Testing..." : "Test connection"}</button>
          )}
        </div>
      </form>

      {connection && (
        <div role="group" aria-label="Disconnect">
          <h3>Disconnect</h3>
          {isAsking ? (
            <>
              <p>PolicyDesk forgets the access token and the app secret. Your conversations stay. Remove the address in Meta&apos;s dashboard too.</p>
              <div className="form-actions">
                <button type="button" onClick={() => disconnect(() => setIsAsking(false))} disabled={!!busy}>
                  {busy === "disconnecting" ? "Disconnecting..." : "Disconnect now"}
                </button>
                <button type="button" onClick={() => setIsAsking(false)} disabled={!!busy}>Cancel</button>
              </div>
            </>
          ) : (
            <button type="button" className="button-secondary" onClick={() => setIsAsking(true)}>Disconnect</button>
          )}
        </div>
      )}
    </>
  );
}

export function qualityText(quality: string | null): string {
  const names: Record<string, string> = { GREEN: "good", YELLOW: "medium", RED: "low" };
  return names[quality ?? ""] ?? "not rated yet";
}
