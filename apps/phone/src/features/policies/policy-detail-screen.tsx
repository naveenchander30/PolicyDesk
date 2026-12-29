import { useCallback, useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { Button } from "@/components/button";
import { Fact } from "@/components/fact";
import { GroupHeading } from "@/components/list-parts";
import { Loaded, useLoad } from "@/components/load";
import { Text } from "@/components/text";
import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { TEXTS } from "@policydesk/shared/texts";
import { PaymentCorrectionForm } from "@/features/payments/payment-correction-form";
import { PaymentHistory } from "@/features/payments/payment-history";
import { PaymentRow } from "@/features/payments/payment-row";
import type { Payment } from "@/features/payments/payment.types";
import { usePaymentChanges } from "@/features/payments/use-payment-changes";
import { useAppNavigation, useAppRoute } from "@/navigation/routes";
import { COLUMN, EDGE } from "@/theme";
import { GraceNote } from "./grace-note";
import { MissedPayments } from "./missed-payments";
import { PolicyDrawing } from "./policy-drawing";
import { policyLabel } from "./policy-label";
import { fetchPolicy } from "./policy.queries";
import { frequencyInWords } from "./policy-words";
import type { PolicyWithPayments } from "./policy.types";

export default function PolicyDetailScreen() {
  const { id } = useAppRoute<"PolicyDetail">().params;
  const load = useLoad(useCallback((signal: AbortSignal) => fetchPolicy(id, signal), [id]));
  const changes = usePaymentChanges(load.reload);
  const [edited, setEdited] = useState<Payment | null>(null);

  return (
    <View style={styles.container}>
      <Loaded load={load}>
        {(policy) => (
          <FlatList
            data={policy.payments}
            keyExtractor={(payment) => payment.id}
            contentContainerStyle={styles.content}
            ListHeaderComponent={<PolicyFacts policy={policy} changes={changes} />}
            ListEmptyComponent={<Text color="dim" style={styles.empty}>No payments yet</Text>}
            ListFooterComponent={
              <PaymentHistory policyId={id} payments={policy.payments} onBringBack={changes.bringBack} />
            }
            renderItem={({ item }) => (
              <PaymentRow
                payment={item}
                client={policy.clients.name}
                marking={changes}
                opens="payment"
                onOpen={() => setEdited(item)}
              />
            )}
          />
        )}
      </Loaded>
      {edited && load.data ? (
        <PaymentCorrectionForm
          payment={edited}
          title={`${load.data.clients.name}, ${policyLabel(load.data)}`}
          changes={changes}
          onClose={() => setEdited(null)}
        />
      ) : null}
      {changes.notice}
    </View>
  );
}

type FactsProps = { policy: PolicyWithPayments; changes: ReturnType<typeof usePaymentChanges> };

function PolicyFacts({ policy, changes }: FactsProps) {
  const navigation = useAppNavigation<"PolicyDetail">();
  const { id } = policy;

  return (
    <View>
      <Text variant="title" accessibilityRole="header">{`Policy ${policy.policy_number ?? "(no number)"}`}</Text>
      <PolicyDrawing policy={policy} draws />
      <GraceNote policy={policy} />
      <View style={styles.actions}>
        <Button title="Add payment" onPress={() => navigation.navigate("PaymentCreate", { policyId: id })} />
        <Button title="Edit" onPress={() => navigation.navigate("PolicyEdit", { id })} isQuiet />
      </View>
      <View style={styles.facts}>
        <Fact label="Client" value={policy.clients.name} />
        <Fact label="Insurance type" value={policy.insurance_types.name} />
        <Fact label="Premium" value={formatRupees(policy.premium_amount)} />
        {policy.frequency ? <Fact label="Frequency" value={frequencyInWords(policy.frequency)} /> : null}
        {policy.auto_instalments ? <Fact label="Payments" value="created for you, 60 days before each is due" /> : null}
        {policy.starts_on ? <Fact label="Starts" value={formatDate(policy.starts_on)} /> : null}
        <Fact label="Signed" value={formatDate(policy.signed_on)} />
        <Fact label="Expires" value={formatDate(policy.expires_on)} />
        <Fact label="Status" value={TEXTS.policyStatus[policy.status]} />
      </View>
      {policy.missed_from ? (
        <MissedPayments policyId={id} onAdd={() => changes.addMissed(id)} isBusy={changes.savingId === id} />
      ) : null}
      <GroupHeading title="Payments" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  // Room at the end so that the notice never covers the last payment.
  content: { ...COLUMN, padding: EDGE, paddingTop: 6, paddingBottom: 96 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 18 },
  facts: { marginTop: 22, gap: 3 },
  empty: { paddingVertical: 16 },
});
