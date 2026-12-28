import { useCallback } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { Button } from "@/components/button";
import { Fact } from "@/components/fact";
import { GroupHeading } from "@/components/list-parts";
import { Loaded, useLoad } from "@/components/load";
import { Text } from "@/components/text";
import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { PaymentRow } from "@/features/payments/payment-row";
import { useMarkPaid } from "@/features/payments/use-mark-paid";
import { useAppNavigation, useAppRoute } from "@/navigation/routes";
import { COLUMN, EDGE } from "@/theme";
import { PolicyDrawing } from "./policy-drawing";
import { fetchPolicy } from "./policy.queries";
import type { PolicyWithPayments } from "./policy.types";

export default function PolicyDetailScreen() {
  const { id } = useAppRoute<"PolicyDetail">().params;
  const load = useLoad(useCallback((signal: AbortSignal) => fetchPolicy(id, signal), [id]));
  const marking = useMarkPaid(load.reload);

  return (
    <View style={styles.container}>
      <Loaded load={load}>
        {(policy) => (
          <FlatList
            data={policy.payments}
            keyExtractor={(payment) => payment.id}
            contentContainerStyle={styles.content}
            ListHeaderComponent={<PolicyFacts policy={policy} />}
            ListEmptyComponent={<Text color="dim" style={styles.empty}>No payments yet</Text>}
            renderItem={({ item }) => <PaymentRow payment={item} client={policy.clients.name} marking={marking} />}
          />
        )}
      </Loaded>
      {marking.notice}
    </View>
  );
}

function PolicyFacts({ policy }: { policy: PolicyWithPayments }) {
  const navigation = useAppNavigation<"PolicyDetail">();
  const { id } = policy;

  return (
    <View>
      <Text variant="title" accessibilityRole="header">{`Policy ${policy.policy_number ?? "(no number)"}`}</Text>
      <PolicyDrawing policy={policy} draws />
      <View style={styles.actions}>
        <Button title="Add Payment" onPress={() => navigation.navigate("PaymentCreate", { policyId: id })} />
        <Button title="Edit" onPress={() => navigation.navigate("PolicyEdit", { id })} isQuiet />
      </View>
      <View style={styles.facts}>
        <Fact label="Client" value={policy.clients.name} />
        <Fact label="Insurance Type" value={policy.insurance_types.name} />
        <Fact label="Premium" value={formatRupees(policy.premium_amount)} />
        <Fact label="Signed" value={formatDate(policy.signed_on)} />
        <Fact label="Expires" value={formatDate(policy.expires_on)} />
        <Fact label="Status" value={policy.status} />
      </View>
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
