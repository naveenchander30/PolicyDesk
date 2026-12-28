"use client";

import { useState } from "react";
import type { Payment } from "./payment.types";
import { paymentInWords } from "./payment-words";
import { usePaymentCorrections } from "./use-payment-corrections";

/** Deletes without a question first, because the message that follows has "Undo", and so has the history. */
export function DeletePaymentButton({ payment }: { payment: Payment }) {
  const { remove } = usePaymentCorrections();
  const [isBusy, setIsBusy] = useState(false);

  async function handleClick() {
    setIsBusy(true);
    await remove(payment);
    setIsBusy(false);
  }

  return (
    <button className="quiet-button" onClick={handleClick} disabled={isBusy} aria-label={`Delete ${paymentInWords(payment)}`}>
      Delete
    </button>
  );
}
