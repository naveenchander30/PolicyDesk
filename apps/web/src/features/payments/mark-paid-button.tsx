"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useToast } from "@/components/toast-context";
import { ALREADY_PAID, errorMessage } from "@policydesk/shared/errors";
import { formatRupees } from "@policydesk/shared/money";
import { markPaymentPaid, undoMarkPaid } from "./payment.queries";
import { Payment } from "./payment.types";

export interface MarkPaidButtonProps {
  payment: Payment;
  clientName: string;
  /** Outlined, for payments that are not late yet. */
  isQuiet?: boolean;
  /** The id of the text that says which payment this is, for lists with many of these buttons. */
  describedBy?: string;
  /** Called when the button is pressed, before anything is saved. */
  onStart?: () => void;
  /** Called as soon as it is saved, before the page has been refreshed. */
  onPaid?: () => void;
  onUndone?: () => void;
}

export function MarkPaidButton({ payment, clientName, isQuiet, describedBy, onStart, onPaid, onUndone }: MarkPaidButtonProps) {
  const router = useRouter();
  const { addToast } = useToast();
  // Stays true until the refreshed page is on screen, so the button cannot be pressed twice.
  const [isSaving, startSaving] = useTransition();

  // Without an amount there is nothing to record as received.
  if (payment.status === "paid" || !payment.amount_due) return null;

  const what = `${formatRupees(payment.amount_due)} from ${clientName}`;

  function handleMarkPaid() {
    onStart?.();
    startSaving(async () => {
      try {
        const paidOn = await markPaymentPaid(payment);
        if (paidOn) {
          onPaid?.();
          addToast(`Marked ${what} as paid.`, "success", { label: "Undo", onClick: () => handleUndo(paidOn) });
        } else {
          addToast(ALREADY_PAID, "info");
        }
        router.refresh();
      } catch (error) {
        // Without an answer from the database it may have been saved all the same.
        const refused = Boolean((error as { code?: string }).code);
        addToast(
          refused
            ? `Could not mark ${what} as paid. ${errorMessage(error)}`
            : `Not sure whether ${what} was marked as paid. ${errorMessage(error)} Pressing "Mark paid" again is safe.`,
          "error"
        );
      }
    });
  }

  async function handleUndo(paidOn: string) {
    try {
      if (await undoMarkPaid(payment, paidOn)) {
        onUndone?.();
        addToast(`Undone. ${what} is unpaid again.`, "success");
      } else {
        addToast("Not undone, because this payment was changed in the meantime.", "info");
      }
      router.refresh();
    } catch (error) {
      addToast(`Could not undo. ${what} is still marked as paid. ${errorMessage(error)}`, "error", {
        label: "Try again",
        onClick: () => handleUndo(paidOn)
      });
    }
  }

  return (
    <button
      className={isQuiet ? "button button-secondary" : "button"}
      onClick={handleMarkPaid}
      disabled={isSaving}
      aria-describedby={describedBy}
    >
      {isSaving ? "Saving..." : "Mark paid"}
    </button>
  );
}
