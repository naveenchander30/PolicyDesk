"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { dayInIndia, formatDate } from "@policydesk/shared/dates";
import { formatRupees, parseRupees } from "@policydesk/shared/money";
import { factsOf, isSamePayment } from "@policydesk/shared/payment-changes";
import { checkPayment, PAYMENT_RULES, type PaymentFacts, type PaymentProblems } from "@policydesk/shared/payment-correction";
import { type ChangedMeanwhile, RecordSaver } from "@policydesk/shared/safe-save";
import { AmountField } from "@/components/amount-field";
import { Field } from "@/components/field";
import { SaveProblem } from "@/components/save-problem";
import type { PolicyWithDetails } from "@/features/policies/policy.types";
import { recordStore } from "@/lib/record-store";
import type { Payment } from "./payment.types";
import { usePaymentCorrections } from "./use-payment-corrections";

const asText = (amount: number | null | undefined) => (amount ? String(amount) : "");

/** What to start with as received. A part of an unpaid payment would look as if the rest was never paid. */
const receivedOf = ({ status, amount_due, amount_paid }: Pick<Payment, "status" | "amount_due" | "amount_paid">) =>
  asText((status === "paid" && amount_paid) || amount_due);

/** Corrects anything about a payment, also one that is already marked as paid. */
export function PaymentCorrectionForm({ policy, payment: opened }: { policy: PolicyWithDetails; payment: Payment }) {
  const router = useRouter();
  const { corrected } = usePaymentCorrections();
  // As it was when the form was opened, or when the agent has loaded what another device had changed.
  const [payment, setPayment] = useState(opened);
  const [saver] = useState(() => new RecordSaver<PaymentFacts>(factsOf(opened), PAYMENT_RULES));
  const [amountDue, setAmountDue] = useState(asText(payment.amount_due));
  const [dueDate, setDueDate] = useState(payment.due_date ?? "");
  const [isPaid, setIsPaid] = useState(payment.status === "paid");
  const [received, setReceived] = useState(receivedOf(payment));
  const [paidOn, setPaidOn] = useState(payment.paid_on ?? "");
  const [problems, setProblems] = useState<PaymentProblems>({});
  const [error, setError] = useState<unknown>(null);
  const [isSaving, setIsSaving] = useState(false);

  const backTo = `/policies/${policy.id}`;
  const wasPaid = payment.status === "paid";
  const takesBack = !isPaid && wasPaid && Boolean(payment.amount_paid);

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
    const checked = checkPayment(input, { wasPaid });
    if ("problems" in checked) return setProblems(checked.problems);

    setProblems({});
    setIsSaving(true);
    setError(null);
    try {
      await saver.save(recordStore("payments", { id: payment.id }), checked.payment);
      // Without a change, "Undo" would take back an earlier one.
      if (!isSamePayment(payment, checked.payment)) corrected(payment, checked.payment);
      router.push(backTo);
      router.refresh();
    } catch (error) {
      setError(error);
    }
    setIsSaving(false);
  }

  /** Brings what was changed elsewhere into the form. Everything else that was typed stays. */
  function loadChange(change: ChangedMeanwhile<PaymentFacts>) {
    const now = factsOf(change.now);
    saver.load(change);
    setPayment({ ...payment, ...now });
    if (change.fields.includes("amount_due")) setAmountDue(asText(now.amount_due));
    if (change.fields.includes("due_date")) setDueDate(now.due_date ?? "");
    if (change.fields.includes("status")) setIsPaid(now.status === "paid");
    if (change.fields.includes("amount_paid")) setReceived(receivedOf(now));
    if (change.fields.includes("paid_on")) setPaidOn(now.paid_on ?? "");
    setError(null);
  }

  return (
    <form method="post" onSubmit={handleSubmit} noValidate>
      <h1>Edit payment</h1>
      <p>{[policy.clients.name, policy.insurance_types.name, policy.policy_number].filter(Boolean).join(", ")}</p>

      <SaveProblem error={error} onLoad={loadChange} />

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
