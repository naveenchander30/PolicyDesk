"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { errorMessage } from "@policydesk/shared/errors";
import { newId } from "@/lib/new-id";
import { createInsuranceTypeFromBrowser, updateInsuranceTypeFromBrowser } from "./insurance-type.queries";
import { InsuranceType } from "./insurance-type.types";

export interface InsuranceTypeFormProps {
  /** The insurance type to edit. Left out when adding one. */
  type?: InsuranceType;
}

export function InsuranceTypeForm({ type }: InsuranceTypeFormProps) {
  const router = useRouter();
  const [newTypeId] = useState(newId);
  const [name, setName] = useState(type?.name || "");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Name is required.");
      return;
    }

    const input = { name: name.trim() };

    setIsSaving(true);
    try {
      await (type ? updateInsuranceTypeFromBrowser(type.id, input) : createInsuranceTypeFromBrowser(newTypeId, input));
      router.push("/insurance-types");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setIsSaving(false);
    }
  }

  return (
    <form method="post" onSubmit={handleSubmit} noValidate>
      <h1>{type ? `Edit ${type.name}` : "Add Insurance Type"}</h1>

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

      <div className="form-actions">
        <button type="submit" disabled={isSaving}>
          {isSaving ? "Saving..." : type ? "Save Changes" : "Create Insurance Type"}
        </button>
        <button type="button" onClick={() => router.push("/insurance-types")}>
          Cancel
        </button>
      </div>
    </form>
  );
}
