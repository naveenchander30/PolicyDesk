"use client";

import { useRouter } from "next/navigation";
import { useToast } from "@/components/toast-context";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { errorMessage } from "@policydesk/shared/errors";
import type { PaymentFacts } from "@policydesk/shared/payment-correction";
import { correctPayment, deletePayment, restorePayment, undoCorrection } from "./payment-corrections";
import type { Payment } from "./payment.types";
import { paymentInWords } from "./payment-words";

const CHANGED_MEANWHILE = "This payment was changed in the meantime. Nothing was saved.";

/** Corrects, deletes and brings back payments, and says what happened with a way back. */
export function usePaymentCorrections() {
  const router = useRouter();
  const { addToast } = useToast();
  const supabase = createBrowserSupabaseClient();

  /** Runs something that can be repeated safely, and offers that when it fails. */
  async function withRetry(failed: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      addToast(`${failed} ${errorMessage(error)}`, "error", { label: "Try again", onClick: () => withRetry(failed, work) });
    }
    router.refresh();
  }

  return {
    /** True once it is saved. A failure is thrown, for the form to show. */
    async correct(seen: Payment, input: PaymentFacts): Promise<boolean> {
      if ((await correctPayment(supabase, seen, input)) !== "saved") {
        addToast(CHANGED_MEANWHILE, "info");
        router.refresh();
        return false;
      }
      addToast("Payment corrected.", "success", {
        label: "Undo",
        onClick: () =>
          withRetry("Not undone.", async () => {
            const isUndone = (await undoCorrection(supabase, { ...seen, ...input })) === "saved";
            addToast(isUndone ? "Undone. The payment is as before." : "Not undone, because this payment was changed in the meantime.", isUndone ? "success" : "info");
          })
      });
      return true;
    },

    remove: (seen: Payment) =>
      withRetry(`${paymentInWords(seen)} was not deleted.`, async () => {
        if ((await deletePayment(supabase, seen)) !== "saved") return addToast(CHANGED_MEANWHILE, "info");
        addToast(`Deleted ${paymentInWords(seen)}.`, "success", { label: "Undo", onClick: () => bringBack(seen) });
      }),

    bringBack
  };

  function bringBack(payment: Payment): Promise<void> {
    return withRetry(`${paymentInWords(payment)} was not brought back.`, async () => {
      const isBack = await restorePayment(supabase, payment.id);
      addToast(isBack ? `${paymentInWords(payment)} is back.` : "This payment is there already.", isBack ? "success" : "info");
    });
  }
}
