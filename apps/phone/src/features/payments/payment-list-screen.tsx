import { useCallback, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { ActivityIndicator, Button, Chip, FAB, Text, useTheme } from "react-native-paper";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Loaded, useLoad } from "@/components/load";
import { policyLabel } from "@/features/policies/policy-label";
import { useAppNavigation, useAppRoute } from "@/navigation/routes";
import { PaymentCard } from "./payment-card";
import { fetchPayments, PaymentView } from "./payment.queries";
import { useMarkPaid } from "./use-mark-paid";

const VIEWS: Record<PaymentView, { label: string; emptyText: string }> = {
  unpaid: { label: "Unpaid", emptyText: "No payments are waiting to be paid" },
  overdue: { label: "Overdue", emptyText: "No payments are overdue" },
  paid: { label: "Paid", emptyText: "No payments have been marked as paid yet" },
};

const FIRST_ROWS = 50;

export default function PaymentListScreen() {
  const navigation = useAppNavigation<"PaymentList">();
  const view = useAppRoute<"PaymentList">().params?.view ?? "unpaid";
  const [limit, setLimit] = useState(FIRST_ROWS);
  const { colors } = useTheme();

  // Loading more reads the list again from its start. Payments move up when an earlier one is marked as
  // paid, so asking only for the next rows would skip some.
  const load = useLoad(
    useCallback(
      async (signal: AbortSignal) => ({ view, limit, payments: await fetchPayments(view, limit, signal) }),
      [view, limit],
    ),
  );
  // The previous view stays loaded until the new one arrives, but must not be shown as if it were the new one.
  const data = load.data?.view === view ? load.data : undefined;
  const marking = useMarkPaid(load.reload);

  function show(newView: PaymentView) {
    navigation.setParams({ view: newView });
    setLimit(FIRST_ROWS);
  }

  return (
    <View style={styles.container}>
      <View style={styles.filters}>
        {(Object.keys(VIEWS) as PaymentView[]).map((key) => (
          <Chip key={key} selected={view === key} onPress={() => show(key)}>
            {VIEWS[key].label}
          </Chip>
        ))}
      </View>
      <Loaded load={{ ...load, data }}>
        {({ payments, limit }) => {
          const mayHaveMore = payments.length === limit;
          return (
            <FlatList
              data={payments}
              keyExtractor={(payment) => payment.id}
              contentContainerStyle={styles.list}
              // The bar above the list already shows that it is loading.
              refreshControl={<RefreshControl refreshing={false} onRefresh={load.reload} tintColor={colors.primary} />}
              onEndReached={() => {
                if (mayHaveMore) setLimit(limit * 2);
              }}
              ListFooterComponent={mayHaveMore && !load.error ? <ActivityIndicator /> : null}
              ListEmptyComponent={
                <View style={styles.empty}>
                  <MaterialCommunityIcons name="credit-card-outline" size={64} color={colors.outline} />
                  <Text style={{ color: colors.onSurfaceVariant }}>{VIEWS[view].emptyText}</Text>
                  <Button mode="contained" onPress={() => navigation.navigate("PaymentCreate")}>Record Payment</Button>
                </View>
              }
              renderItem={({ item }) => (
                <PaymentCard payment={item} client={item.policies.clients.name} marking={marking}>
                  <Text variant="titleMedium" style={{ color: colors.onSurface }}>{item.policies.clients.name}</Text>
                  <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{policyLabel(item.policies)}</Text>
                </PaymentCard>
              )}
            />
          );
        }}
      </Loaded>
      <FAB
        icon="plus"
        accessibilityLabel="Record Payment"
        style={[styles.fab, { backgroundColor: colors.primary }]}
        color={colors.onPrimary}
        onPress={() => navigation.navigate("PaymentCreate")}
      />
      {marking.snackbar}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  filters: { flexDirection: "row", padding: 8, gap: 8 },
  // Room at the end so that the round button never covers the last payment.
  list: { padding: 8, paddingBottom: 88, gap: 8 },
  empty: { alignItems: "center", padding: 48, gap: 16 },
  fab: { position: "absolute", right: 16, bottom: 16 },
});
