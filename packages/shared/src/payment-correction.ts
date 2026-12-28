import { dayInIndia, isDay } from "./dates";
import { TEXTS } from "./texts";

/** What an agent can correct about a payment. The amounts are rupees, the dates days in India. */
export type PaymentFacts = {
  amount_due: number | null;
  due_date: string | null;
  status: "pending" | "paid";
  amount_paid: number | null;
  paid_on: string | null;
};

export type PaymentProblems = Partial<Record<keyof PaymentFacts, string>>;

/**
 * Checks a correction by the same rules as the database, plus what only a person
 * can get wrong. For an unpaid payment, whatever was received is taken back.
 */
export function checkPayment(
  input: PaymentFacts,
  today: string = dayInIndia()
): { payment: PaymentFacts } | { problems: PaymentProblems } {
  const texts = TEXTS.payment;
  const problems: PaymentProblems = {};
  const isAmount = (amount: number | null) => amount !== null && Number.isFinite(amount) && amount > 0;

  if (!isAmount(input.amount_due)) problems.amount_due = texts.amountMissing;
  if (!input.due_date) problems.due_date = texts.dueDateMissing;
  else if (!isDay(input.due_date)) problems.due_date = texts.dateWrong;

  if (input.status === "paid") {
    if (!isAmount(input.amount_paid)) problems.amount_paid = texts.receivedMissing;
    if (!input.paid_on) problems.paid_on = texts.paidOnMissing;
    else if (!isDay(input.paid_on)) problems.paid_on = texts.dateWrong;
    else if (input.paid_on > today) problems.paid_on = texts.paidOnLater;
  }
  if (Object.keys(problems).length > 0) return { problems };

  return {
    payment: input.status === "paid" ? input : { ...input, amount_paid: 0, paid_on: null }
  };
}
