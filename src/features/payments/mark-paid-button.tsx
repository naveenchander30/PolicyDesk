"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useToast } from "@/components/toast-context";
import { errorMessage } from "@/lib/errors";
import { formatRupees } from "@/lib/money";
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
        if (await markPaymentPaid(payment)) {
          addToast(`Marked ${what} as paid.`, "success", { label: "Undo", onClick: handleUndo });
        } else {
          addToast("This payment was already marked as paid.", "info");
        }
        router.refresh();
      } catch (error) {
        addToast(`Could not mark ${what} as paid. ${errorMessage(error)}`, "error");
      }
    });
  }

  async function handleUndo() {
    try {
      await undoMarkPaid(payment);
      addToast(`Undone. ${what} is unpaid again.`, "success");
      router.refresh();
    } catch (error) {
      addToast(`Could not undo. ${what} is still marked as paid. ${errorMessage(error)}`, "error", {
        label: "Try again",
        onClick: handleUndo
      });
    }
  }

  return (
    <button onClick={handleMarkPaid} disabled={isSaving}>
      {isSaving ? "Saving..." : "Mark paid"}
    </button>
  );
}
