"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { dayInIndia, formatDate } from "@policydesk/shared/dates";
import { errorMessage } from "@policydesk/shared/errors";
import { formatRupees, parseRupees } from "@policydesk/shared/money";
import { checkPayment, type PaymentFacts, type PaymentProblems } from "@policydesk/shared/payment-correction";
import { AmountField } from "@/components/amount-field";
import { Field } from "@/components/field";
import type { PolicyWithDetails } from "@/features/policies/policy.types";
import type { Payment } from "./payment.types";
import { usePaymentCorrections } from "./use-payment-corrections";

const asText = (amount: number | null | undefined) => (amount ? String(amount) : "");

/** Corrects anything about a payment, also one that is already marked as paid. */
export function PaymentCorrectionForm({ policy, payment }: { policy: PolicyWithDetails; payment: Payment }) {
  const router = useRouter();
  const { correct } = usePaymentCorrections();
  const [amountDue, setAmountDue] = useState(asText(payment.amount_due));
  const [dueDate, setDueDate] = useState(payment.due_date ?? "");
  const [isPaid, setIsPaid] = useState(payment.status === "paid");
  const [received, setReceived] = useState(asText(payment.amount_paid || payment.amount_due));
  const [paidOn, setPaidOn] = useState(payment.paid_on ?? "");
  const [problems, setProblems] = useState<PaymentProblems & { form?: string }>({});
  const [isSaving, setIsSaving] = useState(false);

  const backTo = `/policies/${policy.id}`;
  const takesBack = !isPaid && payment.status === "paid" && Boolean(payment.amount_paid);

  const missing = (parseRupees(amountDue) ?? 0) - (parseRupees(received) ?? Infinity);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const input: PaymentFacts = {
      amount_due: parseRupees(amountDue),
      due_date: dueDate || null,
      status: isPaid ? "paid" : "pending",
      amount_paid: isPaid ? parseRupees(received) : (payment.amount_paid ?? null),
      paid_on: isPaid ? paidOn || null : (payment.paid_on ?? null)
    };
    const checked = checkPayment(input);
    if ("problems" in checked) return setProblems(checked.problems);

    setProblems({});
    setIsSaving(true);
    try {
      if (await correct(payment, checked.payment)) {
        router.push(backTo);
        router.refresh();
      }
    } catch (error) {
      setProblems({ form: errorMessage(error) });
    }
    setIsSaving(false);
  }

  return (
    <form method="post" onSubmit={handleSubmit} noValidate>
      <h1>Edit payment</h1>
      <p>{[policy.clients.name, policy.insurance_types.name, policy.policy_number].filter(Boolean).join(", ")}</p>

      {problems.form && <p className="field-error" role="alert">{problems.form}</p>}

      <AmountField label="Amount due (₹)" name="amount_due" value={amountDue} onChange={setAmountDue} disabled={isSaving} error={problems.amount_due} />
      <Field label="Due date" error={problems.due_date}>
        {(ids) => <input {...ids} name="due_date" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} disabled={isSaving} />}
      </Field>

      <fieldset className="choices" disabled={isSaving}>
        <legend>Status</legend>
        <label><input type="radio" name="status" checked={!isPaid} onChange={() => setIsPaid(false)} /> Not paid</label>
        <label>
          <input
            type="radio"
            name="status"
            checked={isPaid}
            onChange={() => {
              setIsPaid(true);
              setPaidOn(paidOn || dayInIndia());
            }}
          />{" "}
          Paid
        </label>
      </fieldset>

      {takesBack && (
        <p className="notice" role="note">
          {formatRupees(payment.amount_paid)} received{payment.paid_on && ` on ${formatDate(payment.paid_on)}`} will be removed.
        </p>
      )}
      {isPaid && (
        <>
          <AmountField label="Amount received (₹)" name="amount_paid" value={received} onChange={setReceived} disabled={isSaving} error={problems.amount_paid} />
          {missing > 0 && (
            <p className="notice" role="note">{formatRupees(missing)} less than what is due. Marked as paid, it is not asked for any more.</p>
          )}
          <Field label="Paid on" error={problems.paid_on}>
            {(ids) => (
              <input {...ids} name="paid_on" type="date" max={dayInIndia()} value={paidOn} onChange={(event) => setPaidOn(event.target.value)} disabled={isSaving} />
            )}
          </Field>
        </>
      )}

      <div className="form-actions">
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving..." : "Save changes"}</button>
        <button type="button" onClick={() => router.push(backTo)}>Cancel</button>
      </div>
    </form>
  );
}
