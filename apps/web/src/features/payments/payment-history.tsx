"use client";

import { useEffect, useState } from "react";
import { dayInIndia, formatDate } from "@policydesk/shared/dates";
import { errorMessage } from "@policydesk/shared/errors";
import { formatRupees } from "@policydesk/shared/money";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { fetchPaymentHistory, type PaymentEvent } from "./payment-corrections";
import type { Payment } from "./payment.types";
import { paymentInWords } from "./payment-words";
import { usePaymentCorrections } from "./use-payment-corrections";

const FACTS: { fact: keyof Payment; name: string; inWords: (value: never) => string }[] = [
  { fact: "amount_due", name: "amount due", inWords: (value: number | null) => formatRupees(value || null) },
  { fact: "due_date", name: "due date", inWords: (value: string | null) => formatDate(value) },
  { fact: "status", name: "status", inWords: (value: string) => (value === "paid" ? "paid" : "not paid") },
  { fact: "amount_paid", name: "received", inWords: (value: number | null) => formatRupees(value || null) },
  { fact: "paid_on", name: "paid on", inWords: (value: string | null) => formatDate(value) }
];

/** One event as a sentence, such as "Due 1 Dec 2026: amount due ₹12,000 → ₹12,500". */
export function eventInWords({ action, before, after }: PaymentEvent): string {
  const payment = (before ?? after)!;
  if (action === "deleted") return `Deleted: ${paymentInWords(payment)}`;
  if (action === "restored") return `Brought back: ${paymentInWords(payment)}`;

  const changes = FACTS.filter(({ fact }) => (before?.[fact] || null) !== (after?.[fact] || null)).map(
    ({ fact, name, inWords }) => `${name} ${inWords(before?.[fact] as never)} → ${inWords(after?.[fact] as never)}`
  );
  return `${payment.due_date ? `Due ${formatDate(payment.due_date)}` : "Without a due date"}: ${changes.join(", ") || "nothing visible changed"}`;
}

type PaymentHistoryProps = {
  policyId: string;
  /** The payments on the page. Whatever changes them also adds to the history. */
  payments: Payment[];
};

/** What was changed and deleted on a policy. It is only read when somebody opens it. */
export function PaymentHistory({ policyId, payments }: PaymentHistoryProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [events, setEvents] = useState<PaymentEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { bringBack } = usePaymentCorrections();

  useEffect(() => {
    if (!isOpen) return;
    let isCurrent = true;
    fetchPaymentHistory(createBrowserSupabaseClient(), policyId).then(
      (found) => {
        if (!isCurrent) return;
        setEvents(found);
        setError(null);
      },
      (reason) => isCurrent && setError(errorMessage(reason))
    );
    return () => {
      isCurrent = false;
    };
  }, [isOpen, policyId, payments, attempt]);

  // Only the latest deletion of a payment can be taken back, and only while the payment is gone.
  const offered = new Set<string>(payments.map(({ id }) => id));
  const isGone = (event: PaymentEvent) => {
    if (event.action !== "deleted" || offered.has(event.payment_id)) return false;
    offered.add(event.payment_id);
    return true;
  };

  return (
    <details className="fold" onToggle={(event) => setIsOpen(event.currentTarget.open)}>
      <summary>Changes to payments</summary>
      {error && (
        <p className="field-error" role="alert">
          The history could not be loaded. {error}{" "}
          <button className="quiet-button" onClick={() => setAttempt(attempt + 1)}>Try again</button>
        </p>
      )}
      {!events && !error && <p className="quiet">Loading...</p>}
      {events?.length === 0 && <p className="quiet">No payment was changed or deleted.</p>}
      {events && events.length > 0 && (
        <ul className="event-list">
          {events.map((event) => (
            <li key={event.id}>
              <i>{formatDate(dayInIndia(new Date(event.happened_at)))}</i>
              {/* Whoever changed the premium of a policy did not touch its payments, and would wonder. */}
              <span>{eventInWords(event)}{event.is_automatic && ", by PolicyDesk"}</span>
              {isGone(event) && <button className="quiet-button" onClick={() => bringBack(event.before!)}>Bring back</button>}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
