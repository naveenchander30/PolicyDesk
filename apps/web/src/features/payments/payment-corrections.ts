import type { SupabaseClient } from "@supabase/supabase-js";
import type { PaymentFacts } from "@policydesk/shared/payment-correction";
import type { Payment } from "./payment.types";

// These work with the browser's client and the server's.

const FACTS = ["amount_due", "due_date", "status", "amount_paid", "paid_on"] as const;

const factsOf = (payment: Payment) =>
  Object.fromEntries(FACTS.map((fact) => [fact, payment[fact] ?? null])) as PaymentFacts;

/** One line of what happened to a payment. */
export type PaymentEvent = {
  id: string;
  payment_id: string;
  action: "changed" | "deleted" | "restored";
  before: Payment | null;
  after: Payment | null;
  happened_at: string;
};

/** "changed-meanwhile": the payment is not as the agent saw it any more, or gone. Nothing was saved then. */
export type Correction = "saved" | "changed-meanwhile";

/** Limits a change to the payment as the agent saw it, so that nobody's work on another device is overwritten. */
function asSeen<Query extends { eq(column: string, value: unknown): Query; is(column: string, value: null): Query }>(
  query: Query,
  seen: Payment
): Query {
  return Object.entries(factsOf(seen)).reduce(
    (narrowed, [fact, value]) => (value === null ? narrowed.is(fact, null) : narrowed.eq(fact, value)),
    query.eq("id", seen.id)
  );
}

/** Corrects a payment. Check the input with checkPayment() first. To undo it, swap the two. */
export async function correctPayment(supabase: SupabaseClient, seen: Payment, input: PaymentFacts): Promise<Correction> {
  const { data, error } = await asSeen(supabase.from("payments").update(input), seen).select("id");
  if (error) throw error;
  return data.length > 0 ? "saved" : "changed-meanwhile";
}

export function undoCorrection(supabase: SupabaseClient, seen: Payment, input: PaymentFacts): Promise<Correction> {
  return correctPayment(supabase, { ...seen, ...input }, factsOf(seen));
}

export async function deletePayment(supabase: SupabaseClient, seen: Payment): Promise<Correction> {
  const { data, error } = await asSeen(supabase.from("payments").delete(), seen).select("id");
  if (error) throw error;
  return data.length > 0 ? "saved" : "changed-meanwhile";
}

/** Brings a deleted payment back with its reminders. False when it is there already, or its policy is gone. */
export async function restorePayment(supabase: SupabaseClient, paymentId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("restore_payment", { p_payment_id: paymentId });
  if (error) throw error;
  return data === true;
}

/** What was changed and deleted on a policy, latest first. */
export async function fetchPaymentHistory(supabase: SupabaseClient, policyId: string, limit = 100): Promise<PaymentEvent[]> {
  const { data, error } = await supabase
    .from("payment_history")
    .select("id, payment_id, action, before, after, happened_at")
    .eq("policy_id", policyId)
    .order("happened_at", { ascending: false })
    .order("id")
    .limit(limit);
  if (error) throw error;
  return data as PaymentEvent[];
}
