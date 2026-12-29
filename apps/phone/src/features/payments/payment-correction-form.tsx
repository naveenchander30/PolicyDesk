import { useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { dayInIndia, formatDate } from "@policydesk/shared/dates";
import { formatRupees, parseRupees } from "@policydesk/shared/money";
import { checkPayment } from "@policydesk/shared/payment-correction";
import { AmountField } from "@/components/amount-field";
import { Button } from "@/components/button";
import { DateField } from "@/components/date-field";
import { Form } from "@/components/form";
import { SwitchField } from "@/components/switch-field";
import { Text } from "@/components/text";
import { useInsets } from "@/lib/insets";
import { COLUMN, EDGE, useColors } from "@/theme";
import type { Payment } from "./payment.types";
import type { usePaymentChanges } from "./use-payment-changes";

type Props = {
  payment: Payment;
  /** Whose payment it is, and for what. */
  title: string;
  changes: Pick<ReturnType<typeof usePaymentChanges>, "correct" | "remove">;
  onClose: () => void;
};

const asText = (amount: number | null) => (amount ? String(amount) : "");

/** Corrects anything about a payment, also one that is already marked as paid, or deletes it. */
export function PaymentCorrectionForm({ payment, title, changes, onClose }: Props) {
  const colors = useColors();
  const { top, bottom } = useInsets();
  const wasPaid = payment.status === "paid";
  const [amountDue, setAmountDue] = useState(asText(payment.amount_due));
  const [dueDate, setDueDate] = useState(payment.due_date ?? "");
  const [isPaid, setIsPaid] = useState(wasPaid);
  const [received, setReceived] = useState(asText(payment.amount_paid || payment.amount_due));
  // For an older payment without a day, today would be a wrong guess.
  const [paidOn, setPaidOn] = useState(payment.paid_on ?? (wasPaid ? "" : dayInIndia()));

  async function save(signal: AbortSignal) {
    const checked = checkPayment({
      amount_due: parseRupees(amountDue),
      due_date: dueDate || null,
      status: isPaid ? "paid" : "pending",
      amount_paid: isPaid ? parseRupees(received) : payment.amount_paid,
      paid_on: isPaid ? paidOn || null : payment.paid_on,
    });
    if ("problems" in checked) throw new Error(Object.values(checked.problems)[0]);
    await changes.correct(payment, checked.payment, signal);
  }

  function remove() {
    onClose();
    changes.remove(payment);
  }

  return (
    <Modal visible animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={[styles.page, { backgroundColor: colors.ground, paddingTop: top, paddingBottom: bottom }]}>
        <View style={styles.head}>
          <Text variant="heading" accessibilityRole="header" style={styles.title}>Edit payment</Text>
          <Button title="Close" onPress={onClose} isQuiet />
        </View>
        <Form saveLabel="Save changes" onSave={save} onSaved={onClose} below={<Button title="Delete payment" onPress={remove} isQuiet />}>
          <Text color="dim">{title}</Text>
          <AmountField label="Amount due (₹)" value={amountDue} onChange={setAmountDue} />
          <DateField label="Due date" value={dueDate} onChange={setDueDate} />
          <SwitchField label="Paid" value={isPaid} onChange={setIsPaid} />
          {isPaid ? (
            <>
              <AmountField label="Amount received (₹)" value={received} onChange={setReceived} />
              <DateField label="Paid on" value={paidOn} onChange={setPaidOn} />
            </>
          ) : wasPaid && payment.amount_paid ? (
            <Text accessibilityLiveRegion="polite">
              {formatRupees(payment.amount_paid)} received{payment.paid_on ? ` on ${formatDate(payment.paid_on)}` : ""} will be
              removed.
            </Text>
          ) : null}
        </Form>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  head: { ...COLUMN, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: EDGE, paddingTop: 12 },
  title: { flex: 1 },
});
