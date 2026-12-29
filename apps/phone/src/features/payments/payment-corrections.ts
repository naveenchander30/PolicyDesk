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
  /** PolicyDesk did it by itself, for example because the premium of the policy changed. */
  is_automatic: boolean;
  happened_at: string;
};

const factsOf = ({ amount_due, due_date, status, amount_paid, paid_on }: Payment): PaymentFacts => ({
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
 * Corrects a payment. Check the input with checkPayment() first. False when the payment is no longer as the agent saw
 * it: nothing was saved then.
 */
export async function correctPayment(seen: Payment, input: PaymentFacts, signal: AbortSignal): Promise<boolean> {
  const { data, error } = await asSeen(supabase.from("payments").update(input), seen).select("id").abortSignal(signal);
  if (error) throw error;
  return data.length > 0 || isAlready(seen.id, input, signal);
}

/** When the answer to an earlier try was lost, the change is there already. */
async function isAlready(id: string, wanted: PaymentFacts, signal: AbortSignal): Promise<boolean> {
  const now = await fetchFacts(id, signal);
  return now !== null && Object.entries(now).every(([fact, value]) => value === wanted[fact as keyof PaymentFacts]);
}

/**
 * Puts back what the payment said before it was corrected to `input`. The database does it, because an older payment
 * can have been marked as paid without a day, which nobody may enter today. False when it was changed since.
 */
export async function undoCorrection(seen: Payment, input: PaymentFacts, signal: AbortSignal): Promise<boolean> {
  const { data, error } = await supabase
    .rpc("undo_payment_change", { p_payment_id: seen.id, p_seen: input })
    .abortSignal(signal);
  if (error) throw error;
  return data === true || isAlready(seen.id, factsOf(seen), signal);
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
    .select("id, payment_id, action, before, after, is_automatic, happened_at")
    .eq("policy_id", policyId)
    .order("happened_at", { ascending: false })
    .order("id")
    .limit(100)
    .abortSignal(signal);
  if (error) throw error;
  return data;
}
