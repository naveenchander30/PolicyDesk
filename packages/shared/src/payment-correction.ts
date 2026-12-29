import { dayInIndia, formatDate, isDay } from "./dates";
import { formatRupees } from "./money";
import type { RecordRules } from "./safe-save";
import { fill, TEXTS } from "./texts";

/** What an agent can correct about a payment. The amounts are rupees, the dates days in India. */
export type PaymentFacts = {
  amount_due: number | null;
  due_date: string | null;
  status: "pending" | "paid";
  amount_paid: number | null;
  paid_on: string | null;
};

export type PaymentProblems = Partial<Record<keyof PaymentFacts, string>>;

/** Everything about a payment belongs together: whoever changes the amount has to see whether it was paid meanwhile. */
export const PAYMENT_RULES: RecordRules<PaymentFacts> = {
  what: "payment",
  fields: {
    amount_due: { label: TEXTS.importFields.amountDue, show: formatRupees, isGuarded: true },
    due_date: { label: TEXTS.importFields.dueDate, show: formatDate, isGuarded: true },
    status: { label: TEXTS.importFields.paymentStatus, show: (status: PaymentFacts["status"]) => TEXTS.paymentStatus[status], isGuarded: true },
    amount_paid: { label: TEXTS.importFields.amountPaid, show: formatRupees, isGuarded: true },
    paid_on: { label: TEXTS.importFields.paidOn, show: formatDate, isGuarded: true }
  }
};

/**
 * Checks a new payment or a correction by the same rules as the database, plus what only a person can get wrong. What was
 * received for a part of an unpaid payment stays. Only when a paid payment becomes unpaid, it is taken back.
 */
export function checkPayment(
  input: PaymentFacts,
  { wasPaid = false, today = dayInIndia() }: { wasPaid?: boolean; today?: string } = {}
): { payment: PaymentFacts } | { problems: PaymentProblems } {
  const texts = TEXTS.payment;
  const problems: PaymentProblems = {};
  const isAmount = (amount: number | null) => amount !== null && Number.isFinite(amount) && amount > 0;
  const isPaid = input.status === "paid";
  const received = isPaid || !wasPaid ? input.amount_paid : 0;

  if (!isAmount(input.amount_due)) problems.amount_due = texts.amountMissing;
  else if (!isPaid && received && received >= input.amount_due!) problems.amount_due = fill(texts.coveredAlready, { amount: formatRupees(received) });
  if (!input.due_date) problems.due_date = texts.dueDateMissing;
  else if (!isDay(input.due_date)) problems.due_date = texts.dateWrong;

  if (isPaid) {
    if (!isAmount(input.amount_paid)) problems.amount_paid = texts.receivedMissing;
    if (!input.paid_on) problems.paid_on = texts.paidOnMissing;
    else if (!isDay(input.paid_on)) problems.paid_on = texts.dateWrong;
    else if (input.paid_on > today) problems.paid_on = texts.paidOnLater;
  }
  if (Object.keys(problems).length > 0) return { problems };

  return { payment: { ...input, amount_paid: received, paid_on: isPaid ? input.paid_on : null } };
}
