"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { errorMessage } from "@policydesk/shared/errors";
import { newId } from "@/lib/new-id";
import { linkClient } from "@/features/messages/message.queries";
import { createClientFromBrowser, updateClientFromBrowser } from "./client.queries";
import { Client } from "./client.types";

export interface ClientFormProps {
  /** The client to edit. Left out when adding one. */
  client?: Client;
  /** Known about a new client who wrote on WhatsApp. */
  name?: string;
  phone?: string;
  /** The conversation that belongs to the new client. */
  conversationId?: string;
}

export function ClientForm({ client, name: knownName, phone: knownPhone, conversationId }: ClientFormProps) {
  const router = useRouter();
  const [newClientId] = useState(newId);
  const [name, setName] = useState(client?.name || knownName || "");
  const [phone, setPhone] = useState(client?.phone || knownPhone || "");
  const [email, setEmail] = useState(client?.email || "");
  const [notes, setNotes] = useState(client?.notes || "");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const backTo = client ? `/clients/${client.id}` : conversationId ? `/messages/${conversationId}` : "/clients";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Name is required.");
      return;
    }

    if (!phone.trim()) {
      setError("Phone number is required.");
      return;
    }

    const input = {
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim() || null,
      notes: notes.trim() || null
    };

    setIsSaving(true);
    try {
      if (client) {
        await updateClientFromBrowser(client.id, input);
      } else {
        await createClientFromBrowser(newClientId, input);
        if (conversationId) await linkClient(conversationId, newClientId);
      }
      router.push(backTo);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setIsSaving(false);
    }
  }

  return (
    <form method="post" onSubmit={handleSubmit} noValidate>
      <h1>{client ? `Edit ${client.name}` : "Add Client"}</h1>

      {error && <p className="field-error" role="alert">{error}</p>}

      <label>
        <span>Name</span>
        <input
          name="name"
          onChange={(e) => setName(e.target.value)}
          type="text"
          value={name}
          disabled={isSaving}
          required
        />
      </label>

      <label>
        <span>Phone</span>
        <input
          name="phone"
          onChange={(e) => setPhone(e.target.value)}
          type="tel"
          value={phone}
          disabled={isSaving}
          required
        />
      </label>

      <label>
        <span>Email</span>
        <input
          name="email"
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          value={email}
          disabled={isSaving}
        />
      </label>

      <label>
        <span>Notes</span>
        <textarea
          name="notes"
          onChange={(e) => setNotes(e.target.value)}
          value={notes}
          disabled={isSaving}
          rows={3}
        />
      </label>

      <div className="form-actions">
        <button type="submit" disabled={isSaving}>
          {isSaving ? "Saving..." : client ? "Save Changes" : "Create Client"}
        </button>
        <button type="button" onClick={() => router.push(backTo)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
