import { useCallback, useState } from "react";
import { ALREADY_PAID, errorMessage } from "@policydesk/shared/errors";
import { formatRupees } from "@policydesk/shared/money";
import type { PaymentFacts } from "@policydesk/shared/payment-correction";
import { addMissedInstalments } from "@/features/policies/instalments";
import { withinLimit } from "@/lib/within-limit";
import { markPaymentAsPaid, undoMarkAsPaid } from "./payment.queries";
import { correctPayment, deletePayment, restorePayment, undoCorrection } from "./payment-corrections";
import { paymentInWords } from "./payment-words";
import { NoticeBar } from "./notice-bar";
import { PaidScreen, type PaidMoment } from "./paid-screen";
import { Payment } from "./payment.types";

type Notice = { text: string; undo?: () => void; retry?: () => void; moment?: PaidMoment };

const CHANGED_MEANWHILE = "This payment was changed in the meantime. Nothing was saved.";

/** Without an answer from the database, a change may have been saved all the same. */
const wasRefused = (error: unknown) => Boolean((error as { code?: string }).code);

/**
 * Marks payments as paid, corrects and deletes them, one at a time, and offers to undo it. `reload` brings the screen up to date;
 * `notice` says how it went and belongs at the end of the screen.
 */
export function usePaymentChanges(reload: () => Promise<void>) {
  const [savingId, setSavingId] = useState<string | null>(null);
  const [current, setCurrent] = useState<Notice | null>(null);

  /** `change` saves something and returns what to say about it. */
  async function save(id: string, change: () => Promise<Notice>) {
    setSavingId(id);
    setCurrent(null);
    setCurrent(await change());
    await reload();
    setSavingId(null);
  }

  function markPaid(payment: Payment, client: string) {
    const what = `${formatRupees(payment.amount_due)} from ${client}`;

    save(payment.id, async () => {
      try {
        const saved = await withinLimit((signal) => markPaymentAsPaid(payment, signal));
        if (!saved) return { text: ALREADY_PAID };
        const { paidOn, facts, typeName } = saved;
        return {
          text: `Marked ${what} as paid.`,
          undo: () => undoPaid(payment, what, paidOn),
          moment: { what, facts, typeName },
        };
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

  /** For the form, which shows a failure itself and can then save again. */
  async function correct(seen: Payment, input: PaymentFacts, signal: AbortSignal) {
    const isSaved = await correctPayment(seen, input, signal);
    save(seen.id, async () => (isSaved ? { text: "Payment corrected.", undo: () => undoCorrected(seen, input) } : { text: CHANGED_MEANWHILE }));
  }

  /** Everything below can be done twice without harm, so a failure only offers another try. */
  function saveOrRetry(id: string, failed: string, change: (signal: AbortSignal) => Promise<Notice>) {
    save(id, () =>
      withinLimit(change).catch((error) => ({
        text: `${failed} ${errorMessage(error)}`,
        retry: () => saveOrRetry(id, failed, change),
      })),
    );
  }

  function undoCorrected(seen: Payment, input: PaymentFacts) {
    saveOrRetry(seen.id, "Not undone.", async (signal) => ({
      text: (await undoCorrection(seen, input, signal))
        ? "Undone. The payment is as before."
        : "Not undone, because this payment was changed in the meantime.",
    }));
  }

  function remove(seen: Payment) {
    const what = paymentInWords(seen);
    saveOrRetry(seen.id, `${what} was not deleted.`, async (signal) =>
      (await deletePayment(seen, signal))
        ? { text: `Deleted ${what}.`, undo: () => bringBack(seen) }
        : { text: CHANGED_MEANWHILE },
    );
  }

  function bringBack(payment: Payment) {
    const what = paymentInWords(payment);
    saveOrRetry(payment.id, `${what} was not brought back.`, async (signal) => ({
      text: (await restorePayment(payment.id, signal)) ? `${what} is back.` : "This payment is there already.",
    }));
  }

  /** The payments of the time in which a policy was paused. */
  function addMissed(policyId: string) {
    saveOrRetry(policyId, "Nothing was added.", async (signal) => {
      const added = await addMissedInstalments(policyId, signal);
      return { text: added === 1 ? "Added 1 payment." : `Added ${added} payments.` };
    });
  }

  const close = useCallback(() => setCurrent(null), []);
  const endMoment = useCallback(() => setCurrent((notice) => notice && { ...notice, moment: undefined }), []);

  const notice = current ? (
    <>
      <NoticeBar text={current.text} undo={current.undo} retry={current.retry} isCovered={Boolean(current.moment)} onClose={close} />
      {current.moment && current.undo ? (
        <PaidScreen {...current.moment} onUndo={current.undo} onDone={endMoment} />
      ) : null}
    </>
  ) : null;

  return { savingId, markPaid, correct, remove, bringBack, addMissed, notice };
}
