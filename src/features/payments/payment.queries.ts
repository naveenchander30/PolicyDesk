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

/** Returns false when the payment was already marked as paid, for example on the phone. Nothing is changed then. */
export async function markPaymentPaid({ id, amount_due }: Payment): Promise<boolean> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase
    .from("payments")
    .update({ status: "paid", amount_paid: amount_due, paid_on: dayInIndia() })
    .eq("id", id)
    .eq("status", "pending")
    .select("id");

  if (error) throw error;
  return data.length > 0;
}

/** Puts back what the payment said before it was marked as paid. */
export async function undoMarkPaid({ id, status, amount_paid, paid_on }: Payment): Promise<void> {
  const supabase = createBrowserSupabaseClient();
  const { data, error } = await supabase
    .from("payments")
    .update({ status, amount_paid, paid_on })
    .eq("id", id)
    .select("id");

  if (error) throw error;
  if (data.length === 0) throw new Error("This payment no longer exists.");
}
