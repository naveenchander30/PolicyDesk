"use client";

import { useRouter } from "next/navigation";
import { useToast } from "@/components/toast-context";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { errorMessage } from "@policydesk/shared/errors";
import { whyNotChanged, whyNotUndone } from "@policydesk/shared/payment-changes";
import type { PaymentFacts } from "@policydesk/shared/payment-correction";
import { wasRefused } from "@policydesk/shared/safe-save";
import { deletePayment, restorePayment, undoCorrection } from "./payment-corrections";
import type { Payment } from "./payment.types";
import { paymentInWords } from "./payment-words";

/** Deletes and brings back payments, takes corrections back, and says what happened with a way back. */
export function usePaymentCorrections() {
  const router = useRouter();
  const { addToast } = useToast();
  const supabase = createBrowserSupabaseClient();

  /** Runs something that can be repeated safely, and offers that when it fails. `unsure` is said when no answer came. */
  async function withRetry({ failed, unsure }: { failed: string; unsure: string }, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      addToast(`${wasRefused(error) ? failed : unsure} ${errorMessage(error)}`, "error", {
        label: "Try again",
        onClick: () => withRetry({ failed, unsure }, work)
      });
    }
    router.refresh();
  }

  return {
    /** Says that a correction is saved, and offers to take it back. */
    corrected: (before: Payment, input: PaymentFacts) =>
      addToast("Payment corrected.", "success", {
        label: "Undo",
        onClick: () =>
          withRetry({ failed: "Not undone.", unsure: "Not sure whether it was undone." }, async () => {
            const outcome = await undoCorrection(supabase, { ...before, ...input }, before);
            const isUndone = outcome.state === "saved" || outcome.state === "already";
            addToast(isUndone ? "Undone. The payment is as before." : whyNotUndone(outcome), isUndone ? "success" : "info");
          })
      }),

    remove(seen: Payment) {
      const what = paymentInWords(seen);
      return withRetry({ failed: `${what} was not deleted.`, unsure: `Not sure whether ${what} was deleted.` }, async () => {
        const outcome = await deletePayment(supabase, seen);
        // Still there as it was: another device deleted it and brought it back at the same time. Trying again is safe.
        if (outcome.state === "already") throw new Error("Please try again.");
        if (outcome.state === "changed") return addToast(whyNotChanged(outcome, seen), "info");
        addToast(`Deleted ${what}.`, "success", { label: "Undo", onClick: () => bringBack(seen) });
      });
    },

    bringBack
  };

  function bringBack(payment: Payment): Promise<void> {
    const what = paymentInWords(payment);
    return withRetry({ failed: `${what} was not brought back.`, unsure: `Not sure whether ${what} is back.` }, async () => {
      const isBack = await restorePayment(supabase, payment.id);
      addToast(isBack ? `${what} is back.` : "This payment is there already.", isBack ? "success" : "info");
    });
  }
}
