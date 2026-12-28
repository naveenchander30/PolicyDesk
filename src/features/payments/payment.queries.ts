import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { dayInIndia } from "@/lib/dates";
import { Payment, PaymentInput } from "./payment.types";

export async function createPaymentFromBrowser(input: PaymentInput): Promise<Payment> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase
    .from("payments")
    .insert([input])
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Returns the date it recorded, or null when the payment was already marked as
 * paid, for example on the phone. Nothing is changed then.
 */
export async function markPaymentPaid({ id, amount_due }: Payment): Promise<string | null> {
  const paidOn = dayInIndia();
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase
    .from("payments")
    .update({ status: "paid", amount_paid: amount_due, paid_on: paidOn })
    .eq("id", id)
    .eq("status", "pending")
    .select("id");

  if (error) throw error;
  return data.length > 0 ? paidOn : null;
}

/**
 * Puts back what the payment said before it was marked as paid on `paidOn`.
 * Returns false when somebody has changed it since; their change is kept.
 */
export async function undoMarkPaid(
  { id, status, amount_due, amount_paid, paid_on }: Payment,
  paidOn: string
): Promise<boolean> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase
    .from("payments")
    .update({ status, amount_paid, paid_on })
    .eq("id", id)
    .match({ status: "paid", amount_paid: amount_due, paid_on: paidOn })
    .select("id");

  if (error) throw error;
  return data.length > 0;
}
