import { amountOwed } from "@policydesk/shared/payment-status";
import type { Payment } from "./payment.types";

export type OpenPayment = Pick<Payment, "status" | "amount_due" | "amount_paid" | "due_date">;

/** What somebody has to pay next: everything that is late, or else the next payment. */
export type NextDue = { state: "late" | "coming" | "none"; owed: number; day: string | null };

export function nextDue(payments: OpenPayment[], today: string): NextDue {
  const open = payments
    .filter((payment) => payment.status !== "paid")
    .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
  if (open.length === 0) return { state: "none", owed: 0, day: null };

  const day = open[0].due_date ?? null;
  const isLate = day !== null && day < today;
  const counted = open.filter(({ due_date }) => (isLate ? due_date && due_date < today : (due_date ?? null) === day));
  return { state: isLate ? "late" : "coming", owed: counted.reduce((sum, payment) => sum + amountOwed(payment), 0), day };
}

const RANK = { late: 0, coming: 1, none: 2 };

/** Late ones first, longest late at the top, then whatever is due next. */
export const byNextDue = (a: NextDue, b: NextDue) =>
  RANK[a.state] - RANK[b.state] || (a.day ?? "9999").localeCompare(b.day ?? "9999");
