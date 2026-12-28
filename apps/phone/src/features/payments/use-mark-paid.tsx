import { useState } from "react";
import { Snackbar } from "react-native-paper";
import { errorMessage } from "@/lib/errors";
import { formatRupees } from "@/lib/money";
import { withinLimit } from "@/lib/within-limit";
import { markPaymentAsPaid, undoMarkAsPaid } from "./payment.queries";
import { Payment } from "./payment.types";

type Marked = { payment: Payment; client: string };
type Notice = { text: string; undo?: Marked };

/**
 * Marks payments as paid, one at a time, and offers to undo it. `reload` brings the screen up to date;
 * `snackbar` says how it went and belongs at the bottom of the screen.
 */
export function useMarkPaid(reload: () => Promise<void>) {
  const [savingId, setSavingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  async function save(id: string, change: (signal: AbortSignal) => Promise<void>, done: Notice, undo?: Marked) {
    setSavingId(id);
    setNotice(null);
    try {
      await withinLimit(change);
      setNotice(done);
      await reload();
    } catch (error) {
      setNotice({ text: `${undo ? "Could not undo. " : ""}${errorMessage(error)}`, undo });
      reload();
    } finally {
      setSavingId(null);
    }
  }

  function markPaid(payment: Payment, client: string) {
    save(payment.id, (signal) => markPaymentAsPaid(payment, signal), {
      text: `Marked ${formatRupees(payment.amount_due)} from ${client} as paid.`,
      undo: { payment, client },
    });
  }

  function undoPaid(marked: Marked) {
    const { payment, client } = marked;
    const done = { text: `${formatRupees(payment.amount_due)} from ${client} is unpaid again.` };
    save(payment.id, (signal) => undoMarkAsPaid(payment, signal), done, marked);
  }

  const undo = notice?.undo;
  const snackbar = notice ? (
    <Snackbar
      visible
      duration={8000}
      onDismiss={() => setNotice(null)}
      action={undo ? { label: "Undo", onPress: () => undoPaid(undo) } : undefined}
    >
      {notice.text}
    </Snackbar>
  ) : null;

  return { savingId, markPaid, snackbar };
}
