import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import type { PaymentEvent } from "./payment-corrections";
import type { Payment } from "./payment.types";

/** Such as "₹12,000 due 1 Dec 2026". */
export const paymentInWords = ({ amount_due, due_date }: Pick<Payment, "amount_due" | "due_date">) =>
  `${amount_due ? formatRupees(amount_due) : "Payment without an amount"}${due_date ? ` due ${formatDate(due_date)}` : ""}`;

const FACTS = [
  { fact: "amount_due", name: "amount due" },
  { fact: "due_date", name: "due date" },
  { fact: "status", name: "status" },
  { fact: "amount_paid", name: "received" },
  { fact: "paid_on", name: "paid on" },
] as const;

function valueInWords(value: string | number | null | undefined): string {
  if (typeof value === "number") return formatRupees(value || null);
  if (value === "pending") return "not paid";
  return value === "paid" ? value : formatDate(value);
}

/** One event as a sentence, such as "Due 1 Dec 2026: amount due ₹12,000 → ₹12,500". */
export function eventInWords({ action, before, after }: PaymentEvent): string {
  const payment = (before ?? after)!;
  if (action === "deleted") return `Deleted: ${paymentInWords(payment)}`;
  if (action === "restored") return `Brought back: ${paymentInWords(payment)}`;

  const changes = FACTS.filter(({ fact }) => (before?.[fact] || null) !== (after?.[fact] || null)).map(
    ({ fact, name }) => `${name} ${valueInWords(before?.[fact])} → ${valueInWords(after?.[fact])}`,
  );
  const day = payment.due_date ? `Due ${formatDate(payment.due_date)}` : "Without a due date";
  return `${day}: ${changes.join(", ") || "nothing visible changed"}`;
}
