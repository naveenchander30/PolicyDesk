"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";
import { formatDate } from "@policydesk/shared/dates";
import { errorMessage } from "@policydesk/shared/errors";
import { type Permission, PERMISSION_SOURCES } from "@/lib/messages/message-rules";
import { recordPermission } from "./message.queries";

function useRecordPermission(clientIds: string[]) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const record = (allowed: boolean, source: string, note = "") =>
    startSaving(async () => {
      setError(null);
      try {
        await recordPermission(clientIds, allowed, source, note);
        router.refresh();
      } catch (error) {
        setError(errorMessage(error));
      }
    });

  return { record, isSaving, error };
}

/** Records that clients agreed to WhatsApp messages, and how. */
export function PermissionForm({ clientIds, label }: { clientIds: string[]; label: string }) {
  const { record, isSaving, error } = useRecordPermission(clientIds);
  const [source, setSource] = useState("");
  const [note, setNote] = useState("");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    record(true, source, note);
  }

  return (
    <form method="post" className="permission-form" onSubmit={handleSubmit}>
      <label>
        <span>How did they agree to WhatsApp messages?</span>
        <select value={source} onChange={(e) => setSource(e.target.value)} required disabled={isSaving}>
          <option value="">Choose</option>
          {Object.entries(PERMISSION_SOURCES)
            .filter(([key]) => key !== "client_message")
            .map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>
      <label>
        <span>Note (optional)</span>
        <input type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} disabled={isSaving} />
      </label>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving..." : label}</button>
      </div>
    </form>
  );
}

/** What is recorded about one client, with the switch to stop messages. */
export function PermissionStatus({ clientId, permission }: { clientId: string; permission: Permission | null }) {
  const { record, isSaving, error } = useRecordPermission([clientId]);

  return (
    <div className="permission-status">
      {!permission && <p>Not recorded yet whether this client agreed to WhatsApp messages.</p>}
      {permission && (
        <p>
          <strong>{permission.allowed ? "Agreed to WhatsApp messages" : "Asked not to be messaged"}</strong> on{" "}
          {formatDate(permission.recorded_at)}. {PERMISSION_SOURCES[permission.source]}
          {permission.note ? `: "${permission.note}"` : ""}.
        </p>
      )}
      {!permission?.allowed && <PermissionForm clientIds={[clientId]} label="Record permission" />}
      {permission?.allowed !== false && (
        <button type="button" className="button-secondary" disabled={isSaving} onClick={() => record(false, "other", "Switched off by the agent")}>
          Stop messages to this client
        </button>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}
