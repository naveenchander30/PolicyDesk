import { useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { dayInIndia, formatDate } from "@policydesk/shared/dates";
import { formatRupees, parseRupees } from "@policydesk/shared/money";
import { factsOf } from "@policydesk/shared/payment-changes";
import { checkPayment, PAYMENT_RULES, type PaymentFacts } from "@policydesk/shared/payment-correction";
import { type ChangedMeanwhile, RecordSaver } from "@policydesk/shared/safe-save";
import { AmountField } from "@/components/amount-field";
import { Button } from "@/components/button";
import { DateField } from "@/components/date-field";
import { Form } from "@/components/form";
import { SwitchField } from "@/components/switch-field";
import { Text } from "@/components/text";
import { useInsets } from "@/lib/insets";
import { recordStore } from "@/lib/record-store";
import { COLUMN, EDGE, useColors } from "@/theme";
import type { Payment } from "./payment.types";
import type { usePaymentChanges } from "./use-payment-changes";

type Props = {
  payment: Payment;
  /** Whose payment it is, and for what. */
  title: string;
  changes: Pick<ReturnType<typeof usePaymentChanges>, "corrected" | "remove">;
  onClose: () => void;
};

const asText = (amount: number | null) => (amount ? String(amount) : "");

/** What to start with as received. A part of an unpaid payment would look as if the rest was never paid. */
const receivedOf = ({ status, amount_due, amount_paid }: PaymentFacts) =>
  asText((status === "paid" && amount_paid) || amount_due);

/** Corrects anything about a payment, also one that is already marked as paid, or deletes it. */
export function PaymentCorrectionForm({ payment: opened, title, changes, onClose }: Props) {
  const colors = useColors();
  const { top, bottom } = useInsets();
  // As it was when the form was opened, or when the agent has loaded what another device had changed.
  const [payment, setPayment] = useState(opened);
  const [saver] = useState(() => new RecordSaver<PaymentFacts>(factsOf(opened), PAYMENT_RULES));
  const wasPaid = payment.status === "paid";
  const [amountDue, setAmountDue] = useState(asText(payment.amount_due));
  const [dueDate, setDueDate] = useState(payment.due_date ?? "");
  const [isPaid, setIsPaid] = useState(wasPaid);
  const [received, setReceived] = useState(receivedOf(payment));
  // For an older payment without a day, today would be a wrong guess.
  const [paidOn, setPaidOn] = useState(payment.paid_on ?? (wasPaid ? "" : dayInIndia()));

  async function save(signal: AbortSignal) {
    const checked = checkPayment(
      {
        amount_due: parseRupees(amountDue),
        due_date: dueDate || null,
        status: isPaid ? "paid" : "pending",
        amount_paid: isPaid ? parseRupees(received) : payment.amount_paid,
        paid_on: isPaid ? paidOn || null : payment.paid_on,
      },
      { wasPaid },
    );
    if ("problems" in checked) throw new Error(Object.values(checked.problems)[0]);
    await saver.save(recordStore("payments", payment.id, signal), checked.payment);
    changes.corrected(payment, checked.payment);
  }

  /** Brings what was changed elsewhere into the form. Everything else that was typed stays. */
  function loadChange(change: ChangedMeanwhile<PaymentFacts>) {
    const now = factsOf(change.now);
    const isChanged = (fact: keyof PaymentFacts) => change.fields.includes(fact);
    saver.load(change);
    setPayment({ ...payment, ...now });
    if (isChanged("amount_due")) setAmountDue(asText(now.amount_due));
    if (isChanged("due_date")) setDueDate(now.due_date ?? "");
    if (isChanged("status")) setIsPaid(now.status === "paid");
    if (isChanged("amount_paid")) setReceived(receivedOf(now));
    if (isChanged("paid_on")) setPaidOn(now.paid_on ?? "");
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
        <Form
          saveLabel="Save changes"
          onSave={save}
          onLoad={loadChange}
          onSaved={onClose}
          below={<Button title="Delete payment" onPress={remove} isQuiet />}
        >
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
