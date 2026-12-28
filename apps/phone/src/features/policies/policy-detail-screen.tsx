import { useCallback } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Button, Card, Divider, Text, useTheme } from "react-native-paper";
import { Loaded, useLoad } from "@/components/load";
import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { PaymentCard } from "@/features/payments/payment-card";
import { useMarkPaid } from "@/features/payments/use-mark-paid";
import { useAppNavigation, useAppRoute } from "@/navigation/routes";
import { fetchPolicy } from "./policy.queries";

export default function PolicyDetailScreen() {
  const navigation = useAppNavigation<"PolicyDetail">();
  const { id } = useAppRoute<"PolicyDetail">().params;
  const load = useLoad(useCallback((signal: AbortSignal) => fetchPolicy(id, signal), [id]));
  const marking = useMarkPaid(load.reload);
  const { colors } = useTheme();
  const muted = { color: colors.onSurfaceVariant };

  return (
    <View style={styles.container}>
      <Loaded load={load}>
        {(policy) => (
          <ScrollView contentContainerStyle={styles.content}>
            <Card style={{ backgroundColor: colors.surface }}>
              <Card.Title
                title={`Policy ${policy.policy_number ?? "(no number)"}`}
                titleStyle={{ color: colors.onSurface }}
                titleNumberOfLines={0}
              />
              <Card.Content>
                <Text style={muted}>Client: {policy.clients.name}</Text>
                <Text style={muted}>Insurance Type: {policy.insurance_types.name}</Text>
                <Text style={muted}>Premium: {formatRupees(policy.premium_amount)}</Text>
                <Text style={muted}>Signed: {formatDate(policy.signed_on)}</Text>
                <Text style={muted}>Expires: {formatDate(policy.expires_on)}</Text>
                <Text style={[styles.bold, { color: policy.status === "active" ? colors.primary : colors.error }]}>
                  Status: {policy.status}
                </Text>
              </Card.Content>
              <Card.Actions>
                <Button onPress={() => navigation.navigate("PolicyEdit", { id })}>Edit</Button>
                <Button onPress={() => navigation.navigate("PaymentCreate", { policyId: id })}>Add Payment</Button>
              </Card.Actions>
            </Card>
            <Divider style={{ backgroundColor: colors.outlineVariant }} />
            <Text variant="titleMedium" style={[styles.bold, { color: colors.onBackground }]}>Payments</Text>
            {policy.payments.length === 0 ? <Text style={[styles.empty, muted]}>No payments yet</Text> : null}
            {policy.payments.map((payment) => (
              <PaymentCard key={payment.id} payment={payment} client={policy.clients.name} marking={marking} />
            ))}
          </ScrollView>
        )}
      </Loaded>
      {marking.snackbar}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 12 },
  bold: { fontWeight: "700" },
  empty: { textAlign: "center" },
});
