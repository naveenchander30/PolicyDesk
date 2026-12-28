import type { PaymentFacts } from "@policydesk/shared/payment-correction";
import { supabase } from "@/lib/supabase";
import type { Payment } from "./payment.types";

/** One line of what happened to a payment. */
export type PaymentEvent = {
  id: string;
  payment_id: string;
  action: "changed" | "deleted" | "restored";
  before: Payment | null;
  after: Payment | null;
  happened_at: string;
};

export const factsOf = ({ amount_due, due_date, status, amount_paid, paid_on }: Payment): PaymentFacts => ({
  amount_due,
  due_date,
  status,
  amount_paid,
  paid_on,
});

type Narrowed<Query> = { eq(column: string, value: unknown): Query; is(column: string, value: null): Query };

/** Limits a change to the payment as the agent saw it, so that nobody's work on another device is overwritten. */
function asSeen<Query extends Narrowed<Query>>(query: Query, seen: Payment): Query {
  return Object.entries(factsOf(seen)).reduce(
    (narrowed, [fact, value]) => (value === null ? narrowed.is(fact, null) : narrowed.eq(fact, value)),
    query.eq("id", seen.id),
  );
}

async function fetchFacts(id: string, signal: AbortSignal): Promise<PaymentFacts | null> {
  const { data, error } = await supabase.from("payments").select("*").eq("id", id).abortSignal(signal).maybeSingle();
  if (error) throw error;
  return data && factsOf(data);
}

/**
 * Corrects a payment. Check the input with checkPayment() first. To undo it, swap the two. False when the payment is
 * no longer as the agent saw it: nothing was saved then.
 */
export async function correctPayment(seen: Payment, input: PaymentFacts, signal: AbortSignal): Promise<boolean> {
  const { data, error } = await asSeen(supabase.from("payments").update(input), seen).select("id").abortSignal(signal);
  if (error) throw error;
  if (data.length > 0) return true;

  // When the answer to an earlier try was lost, this very change is there already.
  const now = await fetchFacts(seen.id, signal);
  return now !== null && Object.entries(now).every(([fact, value]) => value === input[fact as keyof PaymentFacts]);
}

/** False when the payment is no longer as the agent saw it: it is still there then. */
export async function deletePayment(seen: Payment, signal: AbortSignal): Promise<boolean> {
  const { data, error } = await asSeen(supabase.from("payments").delete(), seen).select("id").abortSignal(signal);
  if (error) throw error;
  return data.length > 0 || (await fetchFacts(seen.id, signal)) === null;
}

/** Brings a deleted payment back with its reminders. False when it is there already, or its policy is gone. */
export async function restorePayment(paymentId: string, signal: AbortSignal): Promise<boolean> {
  const { data, error } = await supabase.rpc("restore_payment", { p_payment_id: paymentId }).abortSignal(signal);
  if (error) throw error;
  return data === true;
}

/** What was changed and deleted on a policy, latest first. */
export async function fetchPaymentHistory(policyId: string, signal: AbortSignal): Promise<PaymentEvent[]> {
  const { data, error } = await supabase
    .from("payment_history")
    .select("id, payment_id, action, before, after, happened_at")
    .eq("policy_id", policyId)
    .order("happened_at", { ascending: false })
    .order("id")
    .limit(100)
    .abortSignal(signal);
  if (error) throw error;
  return data;
}
