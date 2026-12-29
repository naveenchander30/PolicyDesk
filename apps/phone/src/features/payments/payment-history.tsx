import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { formatDate } from "@policydesk/shared/dates";
import { Button } from "@/components/button";
import { GroupHeading } from "@/components/list-parts";
import { Loaded, useLoad } from "@/components/load";
import { Text } from "@/components/text";
import { useColors } from "@/theme";
import { fetchPaymentHistory, type PaymentEvent } from "./payment-corrections";
import { eventInWords, paymentInWords } from "./payment-words";
import type { Payment } from "./payment.types";

type Props = {
  policyId: string;
  /** The payments on the page. Whatever changes them also adds to the history. */
  payments: Payment[];
  onBringBack: (payment: Payment) => void;
};

/** What was changed and deleted on a policy. It is read only when somebody opens it. */
export function PaymentHistory(props: Props) {
  const [isOpen, setIsOpen] = useState(false);
  if (isOpen) return <Events {...props} />;
  return <Button title="Changes to payments" onPress={() => setIsOpen(true)} isQuiet style={styles.open} />;
}

function Events({ policyId, payments, onBringBack }: Props) {
  const colors = useColors();
  const load = useLoad(
    // Reads it again whenever the payments on the page have changed.
    useCallback((signal: AbortSignal) => fetchPaymentHistory(policyId, signal), [policyId, payments]),
  );

  // Only the latest deletion of a payment can be taken back, and only while the payment is gone.
  const offered = new Set(payments.map(({ id }) => id));
  const isGone = ({ action, payment_id }: PaymentEvent) => {
    if (action !== "deleted" || offered.has(payment_id)) return false;
    offered.add(payment_id);
    return true;
  };

  return (
    <View>
      <GroupHeading title="Changes to payments" />
      <Loaded load={load}>
        {(events) => (
          <>
            {events.length === 0 ? <Text color="dim" style={styles.empty}>No payment was changed or deleted.</Text> : null}
            {events.map((event) => (
              <View key={event.id} style={[styles.event, { borderBottomColor: colors.rule }]}>
                <View style={styles.words}>
                  <Text variant="quiet" color="dim">{formatDate(event.happened_at)}</Text>
                  {/* Whoever changed the premium of a policy did not touch its payments, and would wonder. */}
                  <Text>{`${eventInWords(event)}${event.is_automatic ? ", by PolicyDesk" : ""}`}</Text>
                </View>
                {isGone(event) ? (
                  <Button
                    title="Bring back"
                    accessibilityLabel={`Bring back ${paymentInWords(event.before!)}`}
                    onPress={() => onBringBack(event.before!)}
                    isQuiet
                  />
                ) : null}
              </View>
            ))}
          </>
        )}
      </Loaded>
    </View>
  );
}

const styles = StyleSheet.create({
  open: { alignSelf: "flex-start", marginTop: 26 },
  empty: { paddingVertical: 16 },
  event: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 12, borderBottomWidth: 1 },
  words: { flex: 1, gap: 1 },
});
