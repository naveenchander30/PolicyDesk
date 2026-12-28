import { supabase } from "@/lib/supabase";
import { dayInIndia } from "@policydesk/shared/dates";
import { policyFacts } from "@policydesk/shared/rosette";
import { fetchRows } from "@/features/fetch-rows";
import { insertOnce } from "@/features/insert-once";
import { Payment, PaymentInput, PaymentWithPolicy } from "./payment.types";

export type PaymentView = "unpaid" | "overdue" | "paid";

/** The first `limit` payments of a view: the oldest debts, or the latest that were paid. */
export function fetchPayments(
  view: PaymentView,
  limit: number,
  signal: AbortSignal,
): Promise<PaymentWithPolicy[]> {
  const today = dayInIndia();

  const query = (from: number, to: number) => {
    let payments = supabase
      .from("payments")
      .select("*, policies(policy_number, insurance_types(name), clients(name))")
      .range(from, to);

    if (view === "paid") {
      payments = payments.eq("status", "paid").order("paid_on", { ascending: false, nullsFirst: false });
    } else {
      payments = payments.neq("status", "paid").order("due_date", { nullsFirst: false });
      if (view === "overdue") payments = payments.lt("due_date", today);
    }

    return payments.order("id");
  };

  return fetchRows(query, signal, limit);
}

/** `id` belongs to the form, so that saving it twice adds one payment. */
export function createPayment(id: string, input: PaymentInput, signal: AbortSignal): Promise<void> {
  return insertOnce("payments", { id, ...input }, signal);
}

type History = {
  frequency: string | null;
  insurance_types: { name: string };
  payments: Pick<Payment, "id" | "status" | "due_date" | "paid_on">[];
};

/**
 * Returns the date it recorded and how the policy stands now, or null when the payment was already marked as
 * paid, for example in the web app. Nothing is changed then.
 */
export async function markPaymentAsPaid(payment: Payment, signal: AbortSignal) {
  const paidOn = dayInIndia();
  const { data, error } = await supabase
    .from("payments")
    .update({ status: "paid", amount_paid: payment.amount_due, paid_on: paidOn })
    .eq("id", payment.id)
    .eq("status", "pending")
    .select("id, policies(frequency, insurance_types(name), payments(id, status, due_date, paid_on))")
    .abortSignal(signal);
  if (error) throw error;
  if (data.length === 0) return null;

  const { frequency, insurance_types, payments } = data[0].policies as unknown as History;
  // The answer shows the other payments as they were before this change, and so also this one.
  const others = payments.filter(({ id }) => id !== payment.id);
  const paid = { ...payment, status: "paid", paid_on: paidOn };
  return {
    paidOn,
    facts: policyFacts([...others, paid], frequency, paidOn, paid),
    typeName: insurance_types.name,
  };
}

/**
 * Puts back what the payment said before it was marked as paid on `paidOn`. Returns false when somebody
 * has changed it since; their change is kept.
 */
export async function undoMarkAsPaid(
  { id, status, amount_due, amount_paid, paid_on }: Payment,
  paidOn: string,
  signal: AbortSignal,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("payments")
    .update({ status, amount_paid, paid_on })
    .eq("id", id)
    .match({ status: "paid", amount_paid: amount_due, paid_on: paidOn })
    .select("id")
    .abortSignal(signal);
  if (error) throw error;
  return data.length > 0;
}
