import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import type { Payment } from "./payment.types";

/** Such as "₹12,000 due 1 Dec 2026". */
export const paymentInWords = ({ amount_due, due_date }: Pick<Payment, "amount_due" | "due_date">) =>
  `${amount_due ? formatRupees(amount_due) : "Payment without an amount"}${due_date ? ` due ${formatDate(due_date)}` : ""}`;
