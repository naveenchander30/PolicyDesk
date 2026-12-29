import type { SupabaseClient } from "@supabase/supabase-js";
import { changePayment, factsOf, type PaymentOutcome } from "@policydesk/shared/payment-changes";
import { asSeen } from "@policydesk/shared/safe-save";
import { recordStore } from "@/lib/record-store";
import type { Payment } from "./payment.types";

// These work with the browser's client and the server's.

/** One line of what happened to a payment. */
export type PaymentEvent = {
  id: string;
  payment_id: string;
  action: "changed" | "deleted" | "restored";
  before: Payment | null;
  after: Payment | null;
  /** The commission that was noted for the payment before this. */
  commission: { rate: number; is_first_year: boolean; amount: number } | null;
  /** PolicyDesk did it by itself, for example because the premium of the policy changed. */
  is_automatic: boolean;
  happened_at: string;
};

const read = (supabase: SupabaseClient, id: string) => () => recordStore<Payment>("payments", { id }, supabase).read();

/**
 * Takes the last change of a payment back, while it is still as `now` says: the payment as it is after the
 * correction. The database does it, because an older payment can have been without a day, which nobody may enter today.
 * `before` is what it said before the correction.
 */
export function undoCorrection(supabase: SupabaseClient, now: Payment, before: Payment): Promise<PaymentOutcome> {
  return changePayment(factsOf(before), {
    async write() {
      const { data, error } = await supabase.rpc("undo_payment_change", { p_payment_id: now.id, p_seen: factsOf(now) });
      if (error) throw error;
      return data === true;
    },
    read: read(supabase, now.id)
  });
}

/** "gone" is as good as deleted: an earlier try may have done it, and its answer was lost. */
export function deletePayment(supabase: SupabaseClient, seen: Payment): Promise<PaymentOutcome> {
  return changePayment(factsOf(seen), {
    async write() {
      const { data, error } = await asSeen(supabase.from("payments").delete().eq("id", seen.id), factsOf(seen)).select("id");
      if (error) throw error;
      return data.length > 0;
    },
    read: read(supabase, seen.id)
  });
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
    .select("id, payment_id, action, before, after, commission, is_automatic, happened_at")
    .eq("policy_id", policyId)
    .order("happened_at", { ascending: false })
    .order("id")
    .limit(limit);
  if (error) throw error;
  return data as PaymentEvent[];
}
