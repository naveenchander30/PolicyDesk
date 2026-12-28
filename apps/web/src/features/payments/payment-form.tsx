"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { AmountField } from "@/components/amount-field";
import { PolicyWithDetails } from "@/features/policies/policy.types";
import { errorMessage } from "@policydesk/shared/errors";
import { AMOUNT_HELP, parseRupees } from "@policydesk/shared/money";
import { newId } from "@/lib/new-id";
import { createPaymentFromBrowser } from "./payment.queries";

export interface PaymentFormProps {
  policy: PolicyWithDetails;
}

export function PaymentForm({ policy }: PaymentFormProps) {
  const router = useRouter();
  const [newPaymentId] = useState(newId);
  const [amountDue, setAmountDue] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const backTo = `/policies/${policy.id}`;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const amount = parseRupees(amountDue);
    if (amount === null) {
      setError(AMOUNT_HELP);
      return;
    }

    if (!dueDate) {
      setError("Due date is required.");
      return;
    }

    setIsSaving(true);
    try {
      await createPaymentFromBrowser(newPaymentId, { policy_id: policy.id, amount_due: amount, due_date: dueDate });
      router.push(backTo);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setIsSaving(false);
    }
  }

  return (
    <form method="post" onSubmit={handleSubmit} noValidate>
      <h1>Add payment</h1>
      <p>
        {policy.clients.name}, {policy.insurance_types.name} {policy.policy_number}
      </p>

      {error && <p className="field-error" role="alert">{error}</p>}

      <AmountField
        label="Amount due (₹)"
        name="amount_due"
        value={amountDue}
        onChange={setAmountDue}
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
          required
        />
      </label>

      <div className="form-actions">
        <button type="submit" disabled={isSaving}>
          {isSaving ? "Saving..." : "Add payment"}
        </button>
        <button type="button" onClick={() => router.push(backTo)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
