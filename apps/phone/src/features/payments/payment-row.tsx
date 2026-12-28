import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { dayInIndia, formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { paymentState } from "@policydesk/shared/payment-status";
import { dueInWords } from "@policydesk/shared/rosette";
import { useColors } from "@/theme";
import { Payment } from "./payment.types";
import type { useMarkPaid } from "./use-mark-paid";

export type Marking = Pick<ReturnType<typeof useMarkPaid>, "savingId" | "markPaid">;

function dateLine({ status, paid_on, due_date }: Payment): string {
  if (status === "paid") return paid_on ? `Paid ${formatDate(paid_on)}` : "Paid, date not recorded";
  return due_date ? `Due ${formatDate(due_date)}` : "No due date";
}

type Props = {
  payment: Payment;
  client: string;
  marking: Marking;
  /** Whose payment it is and for what, where the screen does not say so already. */
  children?: ReactNode;
  /** Opens the policy, where the screen is not already about it. */
  onOpen?: () => void;
};

export function PaymentRow({ payment, client, marking, children, onOpen }: Props) {
  const colors = useColors();
  const today = dayInIndia();
  const isLate = paymentState(payment, today) === "overdue";
  // Less or more than what was due may have been received.
  const amount = payment.status === "paid" && payment.amount_paid ? payment.amount_paid : payment.amount_due;

  return (
    <View style={[styles.row, { borderBottomColor: colors.rule }]}>
      <Pressable
        accessibilityRole={onOpen && "button"}
        accessibilityHint={onOpen && "Opens the policy"}
        disabled={!onOpen}
        onPress={onOpen}
        style={({ pressed }) => [styles.facts, pressed && styles.pressed]}
      >
        {children}
        <View style={styles.dates}>
          <Text variant="quiet" color="dim">{dateLine(payment)}</Text>
          {isLate ? <Text variant="quiet" color="lateText">{dueInWords(payment.due_date, today)}</Text> : null}
        </View>
      </Pressable>
      <View style={styles.side}>
        <Text variant="amount">{formatRupees(amount)}</Text>
        <MarkPaidButton payment={payment} client={client} marking={marking} isQuiet={!isLate} />
      </View>
    </View>
  );
}

type ButtonProps = { payment: Payment; client: string; marking: Marking; isQuiet: boolean };

/** Nothing for a payment that is paid, or that has no amount to record. */
export function MarkPaidButton({ payment, client, marking, isQuiet }: ButtonProps) {
  if (payment.status === "paid" || !payment.amount_due) return null;
  return (
    <Button
      title="Mark paid"
      accessibilityLabel={`Mark paid: ${formatRupees(payment.amount_due)} from ${client}`}
      isQuiet={isQuiet}
      isBusy={marking.savingId === payment.id}
      disabled={marking.savingId !== null}
      onPress={() => marking.markPaid(payment, client)}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 13, borderBottomWidth: 1 },
  facts: { flex: 1, gap: 1 },
  pressed: { opacity: 0.6 },
  dates: { flexDirection: "row", flexWrap: "wrap", columnGap: 10 },
  side: { alignItems: "flex-end", gap: 6 },
});
