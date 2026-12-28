"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { AmountField } from "@/components/amount-field";
import { InsuranceType } from "@/features/insurance-types/insurance-type.types";
import { errorMessage } from "@policydesk/shared/errors";
import { AMOUNT_HELP, parseRupees } from "@policydesk/shared/money";
import { newId } from "@/lib/new-id";
import { createPolicyFromBrowser, updatePolicyFromBrowser } from "./policy.queries";
import { Policy } from "./policy.types";

export interface PolicyFormProps {
  client: { id: string; name: string };
  insuranceTypes: InsuranceType[];
  /** The policy to edit. Left out when adding one. */
  policy?: Policy;
}

export function PolicyForm({ client, insuranceTypes, policy }: PolicyFormProps) {
  const router = useRouter();
  const [newPolicyId] = useState(newId);
  const [insuranceTypeId, setInsuranceTypeId] = useState(policy?.insurance_type_id || "");
  const [policyNumber, setPolicyNumber] = useState(policy?.policy_number || "");
  const [premium, setPremium] = useState(policy?.premium_amount?.toString() || "");
  const [dueDate, setDueDate] = useState(policy?.due_date || "");
  const [frequency, setFrequency] = useState(policy ? policy.frequency || "" : "monthly");
  const [status, setStatus] = useState(policy?.status || "active");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const backTo = `/clients/${client.id}`;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!insuranceTypeId) {
      setError("Insurance type is required.");
      return;
    }

    const premiumAmount = parseRupees(premium);
    if (premium.trim() && premiumAmount === null) {
      setError(AMOUNT_HELP);
      return;
    }

    const input = {
      insurance_type_id: insuranceTypeId,
      policy_number: policyNumber.trim() || null,
      premium_amount: premiumAmount,
      due_date: dueDate || null,
      frequency: frequency || null,
      status
    };

    setIsSaving(true);
    try {
      await (policy
        ? updatePolicyFromBrowser(policy.id, input)
        : createPolicyFromBrowser(newPolicyId, { ...input, client_id: client.id }));
      router.push(backTo);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setIsSaving(false);
    }
  }

  return (
    <form method="post" onSubmit={handleSubmit} noValidate>
      <h1>{policy ? "Edit policy" : "Add policy"}</h1>
      <p>Client: {client.name}</p>

      {insuranceTypes.length === 0 && (
        <p>
          A policy needs an insurance type, such as Motor or Health, and there are none yet.{" "}
          <Link href="/insurance-types/new">Add an insurance type</Link>
        </p>
      )}

      {error && <p className="field-error" role="alert">{error}</p>}

      <label>
        <span>Insurance type</span>
        <select
          name="insurance_type_id"
          onChange={(e) => setInsuranceTypeId(e.target.value)}
          value={insuranceTypeId}
          disabled={isSaving}
          required
        >
          <option value="">Select type...</option>
          {insuranceTypes.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
      </label>

      <label>
        <span>Policy number</span>
        <input
          name="policy_number"
          onChange={(e) => setPolicyNumber(e.target.value)}
          type="text"
          value={policyNumber}
          disabled={isSaving}
        />
      </label>

      <AmountField
        label="Premium (₹)"
        name="premium_amount"
        value={premium}
        onChange={setPremium}
        disabled={isSaving}
      />

      <label>
        <span>Due date</span>
        <input
          name="due_date"
          onChange={(e) => setDueDate(e.target.value)}
          type="date"
          value={dueDate}
          disabled={isSaving}
        />
      </label>

      <label>
        <span>Frequency</span>
        <select
          name="frequency"
          onChange={(e) => setFrequency(e.target.value)}
          value={frequency}
          disabled={isSaving}
        >
          <option value="">Not set</option>
          <option value="monthly">Monthly</option>
          <option value="quarterly">Quarterly</option>
          <option value="yearly">Yearly</option>
        </select>
      </label>

      {policy && (
        <label>
          <span>Status</span>
          <select
            name="status"
            onChange={(e) => setStatus(e.target.value)}
            value={status}
            disabled={isSaving}
          >
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
      )}

      <div className="form-actions">
        <button type="submit" disabled={isSaving}>
          {isSaving ? "Saving..." : policy ? "Save changes" : "Create policy"}
        </button>
        <button type="button" onClick={() => router.push(backTo)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
