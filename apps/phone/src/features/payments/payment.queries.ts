import { supabase } from "@/lib/supabase";
import { dayInIndia } from "@/lib/dates";
import { fetchRows } from "@/features/fetch-rows";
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

export async function createPayment(input: PaymentInput, signal: AbortSignal): Promise<void> {
  const { error } = await supabase.from("payments").insert(input).abortSignal(signal);
  if (error) throw error;
}

export async function markPaymentAsPaid(payment: Payment, signal: AbortSignal): Promise<void> {
  const { data, error } = await supabase
    .from("payments")
    .update({ status: "paid", amount_paid: payment.amount_due, paid_on: dayInIndia() })
    .eq("id", payment.id)
    .eq("status", "pending")
    .select("id")
    .abortSignal(signal);
  if (error) throw error;
  if (data.length === 0) throw new Error("This payment was already marked as paid.");
}

/** Puts a payment back to what it was before it was marked as paid. */
export async function undoMarkAsPaid(before: Payment, signal: AbortSignal): Promise<void> {
  const { data, error } = await supabase
    .from("payments")
    .update({ status: before.status, amount_paid: before.amount_paid, paid_on: before.paid_on })
    .eq("id", before.id)
    .select("id")
    .abortSignal(signal);
  if (error) throw error;
  if (data.length === 0) throw new Error("This payment no longer exists.");
}
