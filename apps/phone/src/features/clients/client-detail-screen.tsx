import { useCallback } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { Button, Card, List, Text, useTheme } from "react-native-paper";
import { Loaded, useLoad } from "@/components/load";
import { formatRupees } from "@policydesk/shared/money";
import { amountOwed } from "@/features/payments/payment-status";
import { policyLabel } from "@/features/policies/policy-label";
import { useAppNavigation, useAppRoute } from "@/navigation/routes";
import { fetchClient } from "./client.queries";
import { ClientWithPolicies } from "./client.types";

export default function ClientDetailScreen() {
  const { id } = useAppRoute<"ClientDetail">().params;
  const load = useLoad(useCallback((signal: AbortSignal) => fetchClient(id, signal), [id]));

  return <Loaded load={load}>{(client) => <ClientDetail client={client} />}</Loaded>;
}

const sum = (amounts: (number | null)[]) => amounts.reduce<number>((total, amount) => total + (amount ?? 0), 0);

function ClientDetail({ client }: { client: ClientWithPolicies }) {
  const navigation = useAppNavigation<"ClientDetail">();
  const { colors } = useTheme();
  const { policies } = client;
  const owed = (payments: typeof policies[number]["payments"]) => formatRupees(sum(payments.map(amountOwed)));
  const row = { borderBottomColor: colors.outlineVariant, borderBottomWidth: 0.5 };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Card style={{ backgroundColor: colors.surface }}>
        <Card.Title
          title={client.name}
          titleStyle={{ color: colors.onSurface }}
          titleNumberOfLines={0}
          subtitle={client.email ?? "No email"}
          subtitleStyle={{ color: colors.onSurfaceVariant }}
          subtitleNumberOfLines={0}
        />
        <Card.Content>
          <Text style={{ color: colors.onSurfaceVariant }}>Phone: {client.phone}</Text>
          {client.notes ? <Text style={{ color: colors.onSurfaceVariant }}>Notes: {client.notes}</Text> : null}
        </Card.Content>
        <Card.Actions>
          <Button onPress={() => navigation.navigate("ClientEdit", { id: client.id })}>Edit</Button>
          <Button onPress={() => navigation.navigate("PolicyCreate", { clientId: client.id })}>Add Policy</Button>
        </Card.Actions>
      </Card>
      <Text variant="titleMedium" style={[styles.sectionTitle, { color: colors.onBackground }]}>Policies</Text>
      {policies.length === 0 ? (
        <Text style={[styles.empty, { color: colors.onSurfaceVariant }]}>No policies for this client</Text>
      ) : null}
      {policies.map((policy) => (
        <List.Item
          key={policy.id}
          title={policyLabel(policy)}
          titleStyle={{ color: colors.onSurface }}
          titleNumberOfLines={0}
          description={`Premium ${formatRupees(policy.premium_amount)}, ${policy.status}`}
          descriptionStyle={{ color: colors.onSurfaceVariant }}
          onPress={() => navigation.navigate("PolicyDetail", { id: policy.id })}
          style={row}
        />
      ))}
      {policies.length > 0 ? (
        <>
          <Text variant="titleMedium" style={[styles.sectionTitle, { color: colors.onBackground }]}>Payment Summary</Text>
          {policies.map(({ id, payments, ...policy }) => (
            <List.Item
              key={id}
              title={`${policyLabel(policy)}: ${owed(payments)} remaining`}
              titleStyle={{ color: colors.onSurface }}
              titleNumberOfLines={0}
              description={`Paid: ${formatRupees(sum(payments.map((p) => p.amount_paid)))} of ${formatRupees(sum(payments.map((p) => p.amount_due)))}`}
              descriptionStyle={{ color: colors.onSurfaceVariant }}
              style={row}
            />
          ))}
          <Text style={[styles.total, { color: colors.primary }]}>
            Total Remaining: {owed(policies.flatMap((policy) => policy.payments))}
          </Text>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16 },
  sectionTitle: { marginTop: 24, marginBottom: 8, fontWeight: "700" },
  empty: { textAlign: "center" },
  total: { textAlign: "center", marginTop: 16, fontWeight: "700", fontSize: 16 },
});
