import { useCallback, useState } from "react";
import { ALREADY_PAID, errorMessage } from "@policydesk/shared/errors";
import { formatRupees } from "@policydesk/shared/money";
import { withinLimit } from "@/lib/within-limit";
import { markPaymentAsPaid, undoMarkAsPaid } from "./payment.queries";
import { NoticeBar } from "./notice-bar";
import { PaidScreen, type PaidMoment } from "./paid-screen";
import { Payment } from "./payment.types";

type Notice = { text: string; undo?: () => void; moment?: PaidMoment };

/** Without an answer from the database, a change may have been saved all the same. */
const wasRefused = (error: unknown) => Boolean((error as { code?: string }).code);

/**
 * Marks payments as paid, one at a time, and offers to undo it. `reload` brings the screen up to date;
 * `notice` says how it went and belongs at the end of the screen.
 */
export function useMarkPaid(reload: () => Promise<void>) {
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

  const close = useCallback(() => setCurrent(null), []);
  const endMoment = useCallback(() => setCurrent((notice) => notice && { ...notice, moment: undefined }), []);

  const notice = current ? (
    <>
      <NoticeBar text={current.text} undo={current.undo} isCovered={Boolean(current.moment)} onClose={close} />
      {current.moment && current.undo ? (
        <PaidScreen {...current.moment} onUndo={current.undo} onDone={endMoment} />
      ) : null}
    </>
  ) : null;

  return { savingId, markPaid, notice };
}
