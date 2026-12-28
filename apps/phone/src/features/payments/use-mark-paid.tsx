import { useState } from "react";
import { Snackbar } from "react-native-paper";
import { errorMessage } from "@policydesk/shared/errors";
import { formatRupees } from "@policydesk/shared/money";
import { withinLimit } from "@/lib/within-limit";
import { markPaymentAsPaid, undoMarkAsPaid } from "./payment.queries";
import { Payment } from "./payment.types";

type Notice = { text: string; undo?: () => void };

/** Without an answer from the database, a change may have been saved all the same. */
const wasRefused = (error: unknown) => Boolean((error as { code?: string }).code);

/**
 * Marks payments as paid, one at a time, and offers to undo it. `reload` brings the screen up to date;
 * `snackbar` says how it went and belongs at the bottom of the screen.
 */
export function useMarkPaid(reload: () => Promise<void>) {
  const [savingId, setSavingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  /** `change` saves something and returns what to say about it. */
  async function save(id: string, change: () => Promise<Notice>) {
    setSavingId(id);
    setNotice(null);
    setNotice(await change());
    await reload();
    setSavingId(null);
  }

  function markPaid(payment: Payment, client: string) {
    const what = `${formatRupees(payment.amount_due)} from ${client}`;

    save(payment.id, async () => {
      try {
        const paidOn = await withinLimit((signal) => markPaymentAsPaid(payment, signal));
        if (!paidOn) return { text: "This payment was already marked as paid." };
        return { text: `Marked ${what} as paid.`, undo: () => undoPaid(payment, what, paidOn) };
      } catch (error) {
        const text = wasRefused(error)
          ? `Could not mark ${what} as paid. ${errorMessage(error)}`
          : `Not sure whether ${what} was marked as paid. ${errorMessage(error)} Pressing "Mark paid" again is safe.`;
        return { text };
      }
    });
  }

  function undoPaid(payment: Payment, what: string, paidOn: string) {
    save(payment.id, async () => {
      try {
        return (await withinLimit((signal) => undoMarkAsPaid(payment, paidOn, signal)))
          ? { text: `Undone. ${what} is unpaid again.` }
          : { text: "Nothing to undo, because this payment was changed in the meantime." };
      } catch (error) {
        const text = wasRefused(error)
          ? `Could not undo. ${what} is still marked as paid. ${errorMessage(error)}`
          : `Not sure whether ${what} is unpaid again. ${errorMessage(error)} Pressing "Undo" again is safe.`;
        return { text, undo: () => undoPaid(payment, what, paidOn) };
      }
    });
  }

  const snackbar = notice ? (
    <Snackbar
      visible
      duration={8000}
      onDismiss={() => setNotice(null)}
      action={notice.undo ? { label: "Undo", onPress: notice.undo } : undefined}
    >
      {notice.text}
    </Snackbar>
  ) : null;

  return { savingId, markPaid, snackbar };
}
