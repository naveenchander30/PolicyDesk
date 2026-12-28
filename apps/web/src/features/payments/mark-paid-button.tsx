"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useToast } from "@/components/toast-context";
import { errorMessage } from "@policydesk/shared/errors";
import { formatRupees } from "@policydesk/shared/money";
import { markPaymentPaid, undoMarkPaid } from "./payment.queries";
import { Payment } from "./payment.types";

export interface MarkPaidButtonProps {
  payment: Payment;
  clientName: string;
}

export function MarkPaidButton({ payment, clientName }: MarkPaidButtonProps) {
  const router = useRouter();
  const { addToast } = useToast();
  // Stays true until the refreshed page is on screen, so the button cannot be pressed twice.
  const [isSaving, startSaving] = useTransition();

  // Without an amount there is nothing to record as received.
  if (payment.status === "paid" || !payment.amount_due) return null;

  const what = `${formatRupees(payment.amount_due)} from ${clientName}`;

  function handleMarkPaid() {
    startSaving(async () => {
      try {
        const paidOn = await markPaymentPaid(payment);
        if (paidOn) {
          addToast(`Marked ${what} as paid.`, "success", { label: "Undo", onClick: () => handleUndo(paidOn) });
        } else {
          addToast("This payment was already marked as paid.", "info");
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
    <button onClick={handleMarkPaid} disabled={isSaving}>
      {isSaving ? "Saving..." : "Mark paid"}
    </button>
  );
}
