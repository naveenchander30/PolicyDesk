import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Button, Card, Text, useTheme } from "react-native-paper";
import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { paymentState } from "@policydesk/shared/payment-status";
import { Payment } from "./payment.types";
import type { useMarkPaid } from "./use-mark-paid";

const BADGES = {
  overdue: { label: "Overdue", color: "onErrorContainer", background: "errorContainer" },
  pending: { label: "Pending", color: "onTertiaryContainer", background: "tertiaryContainer" },
  paid: { label: "Paid", color: "onSecondaryContainer", background: "secondaryContainer" },
} as const;

function dateLine({ status, paid_on, due_date }: Payment): string {
  if (status === "paid") return paid_on ? `Paid ${formatDate(paid_on)}` : "Paid, date not recorded";
  return due_date ? `Due ${formatDate(due_date)}` : "No due date";
}

type Props = {
  payment: Payment;
  client: string;
  marking: Pick<ReturnType<typeof useMarkPaid>, "savingId" | "markPaid">;
  /** Whose payment it is and for what, where the screen does not say so already. */
  children?: ReactNode;
};

export function PaymentCard({ payment, client, marking, children }: Props) {
  const { colors, roundness } = useTheme();
  const badge = BADGES[paymentState(payment)];
  // Less or more than what was due may have been received.
  const amount = payment.status === "paid" && payment.amount_paid ? payment.amount_paid : payment.amount_due;

  return (
    <Card style={{ backgroundColor: colors.surface }}>
      <Card.Content style={styles.content}>
        <View style={styles.facts}>
          {children}
          <Text variant="titleMedium" style={{ color: colors.onSurface }}>{formatRupees(amount)}</Text>
          <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{dateLine(payment)}</Text>
        </View>
        <View style={styles.side}>
          <Text
            variant="labelMedium"
            style={[
              styles.badge,
              { color: colors[badge.color], backgroundColor: colors[badge.background], borderRadius: roundness },
            ]}
          >
            {badge.label}
          </Text>
          {payment.status !== "paid" && payment.amount_due ? (
            <Button
              mode="outlined"
              loading={marking.savingId === payment.id}
              disabled={marking.savingId !== null}
              onPress={() => marking.markPaid(payment, client)}
            >
              Mark paid
            </Button>
          ) : null}
        </View>
      </Card.Content>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { flexDirection: "row", gap: 12 },
  facts: { flex: 1 },
  side: { alignItems: "flex-end", justifyContent: "space-between", gap: 12 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, overflow: "hidden" },
});
