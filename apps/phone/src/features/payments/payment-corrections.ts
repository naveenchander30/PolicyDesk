import { changePayment, factsOf, type PaymentOutcome } from "@policydesk/shared/payment-changes";
import type { PaymentFacts } from "@policydesk/shared/payment-correction";
import { asSeen } from "@policydesk/shared/safe-save";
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

export async function fetchFacts(id: string, signal: AbortSignal): Promise<PaymentFacts | null> {
  const { data, error } = await supabase.from("payments").select("*").eq("id", id).abortSignal(signal).maybeSingle();
  if (error) throw error;
  return data && factsOf(data);
}

/**
 * Puts back what the payment said before it was corrected to `input`. The database does it, because an older payment
 * can have been marked as paid without a day, which nobody may enter today.
 */
export function undoCorrection(before: Payment, input: PaymentFacts, signal: AbortSignal): Promise<PaymentOutcome> {
  return changePayment(factsOf(before), {
    async write() {
      const { data, error } = await supabase
        .rpc("undo_payment_change", { p_payment_id: before.id, p_seen: input })
        .abortSignal(signal);
      if (error) throw error;
      return data === true;
    },
    read: () => fetchFacts(before.id, signal),
  });
}

/** Deletes a payment as the agent saw it. "gone" is as good as "saved" here. */
export function deletePayment(seen: Payment, signal: AbortSignal): Promise<PaymentOutcome> {
  return changePayment(factsOf(seen), {
    async write() {
      const { data, error } = await asSeen(supabase.from("payments").delete().eq("id", seen.id), factsOf(seen))
        .select("id")
        .abortSignal(signal);
      if (error) throw error;
      return data.length > 0;
    },
    read: () => fetchFacts(seen.id, signal),
  });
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
