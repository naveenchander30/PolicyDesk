import { useCallback, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { Choices, Empty, ListHeader } from "@/components/list-parts";
import { Loaded, useLoad } from "@/components/load";
import { Loading } from "@/components/loading";
import { Text } from "@/components/text";
import { policyLabel } from "@/features/policies/policy-label";
import { useAppNavigation, useAppRoute } from "@/navigation/routes";
import { COLUMN, EDGE, useColors } from "@/theme";
import { PaymentRow } from "./payment-row";
import { fetchPayments, PaymentView } from "./payment.queries";
import { useMarkPaid } from "./use-mark-paid";

const VIEWS: { value: PaymentView; label: string }[] = [
  { value: "unpaid", label: "Unpaid" },
  { value: "overdue", label: "Overdue" },
  { value: "paid", label: "Paid" },
];

const EMPTY_TEXT: Record<PaymentView, string> = {
  unpaid: "No payments are waiting to be paid",
  overdue: "No payments are overdue",
  paid: "No payments have been marked as paid yet",
};

const FIRST_ROWS = 50;

export default function PaymentListScreen() {
  const navigation = useAppNavigation<"PaymentList">();
  const view = useAppRoute<"PaymentList">().params?.view ?? "unpaid";
  const [limit, setLimit] = useState(FIRST_ROWS);
  const colors = useColors();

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
  const record = { title: "Record Payment", onPress: () => navigation.navigate("PaymentCreate") };

  function show(newView: PaymentView) {
    navigation.setParams({ view: newView });
    setLimit(FIRST_ROWS);
  }

  return (
    <View style={styles.container}>
      <ListHeader title="Payments" action={record} />
      <Choices choices={VIEWS} value={view} onChange={show} />
      <Loaded load={{ ...load, data }}>
        {({ payments, limit }) => {
          const mayHaveMore = payments.length === limit;
          return (
            <FlatList
              data={payments}
              keyExtractor={(payment) => payment.id}
              contentContainerStyle={styles.list}
              // The line above the list already shows that it is loading.
              refreshControl={<RefreshControl refreshing={false} onRefresh={load.reload} tintColor={colors.text} />}
              onEndReached={() => {
                if (mayHaveMore) setLimit(limit * 2);
              }}
              ListFooterComponent={mayHaveMore && !load.error ? <Loading /> : null}
              ListEmptyComponent={<Empty text={EMPTY_TEXT[view]} action={record} />}
              renderItem={({ item }) => (
                <PaymentRow payment={item} client={item.policies.clients.name} marking={marking}>
                  <Text variant="name">{item.policies.clients.name}</Text>
                  <Text color="dim">{policyLabel(item.policies)}</Text>
                </PaymentRow>
              )}
            />
          );
        }}
      </Loaded>
      {marking.notice}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  // Room at the end so that the notice never covers the last payment.
  list: { ...COLUMN, paddingHorizontal: EDGE, paddingBottom: 88 },
});
