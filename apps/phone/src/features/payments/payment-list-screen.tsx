import { memo, useCallback, useEffect, useRef, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { Choices, Empty, ListHeader } from "@/components/list-parts";
import { Loaded, useLoad } from "@/components/load";
import { Loading } from "@/components/loading";
import { Problem } from "@/components/problem";
import { Text } from "@/components/text";
import { withinLimit } from "@/lib/within-limit";
import { errorMessage } from "@policydesk/shared/errors";
import { policyLabel } from "@/features/policies/policy-label";
import { useAppNavigation, useAppRoute } from "@/navigation/routes";
import { COLUMN, EDGE, useColors } from "@/theme";
import { type Marking, PaymentRow } from "./payment-row";
import { fetchPayments, PaymentView } from "./payment.queries";
import type { PaymentWithPolicy } from "./payment.types";
import { usePaymentChanges } from "./use-payment-changes";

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

const ROWS_AT_ONCE = 50;

type Rows = { view: PaymentView; payments: PaymentWithPolicy[]; mayHaveMore: boolean };

export default function PaymentListScreen() {
  const navigation = useAppNavigation<"PaymentList">();
  const view = useAppRoute<"PaymentList">().params?.view ?? "unpaid";
  const colors = useColors();
  // How many rows the agent has scrolled to. Reading the list again brings all of them, so that it does not jump.
  const wanted = useRef(ROWS_AT_ONCE);

  const load = useLoad(
    useCallback(
      async (signal: AbortSignal): Promise<Rows> => {
        const payments = await fetchPayments(view, wanted.current, signal);
        return { view, payments, mayHaveMore: payments.length === wanted.current };
      },
      [view],
    ),
  );
  // The previous view stays loaded until the new one arrives, but must not be shown as if it were the new one.
  const first = load.data?.view === view ? load.data : undefined;
  // The same rows with more at the end, until the list is read again.
  const [longer, setLonger] = useState<{ first: Rows; rows: Rows }>();
  const data = longer && longer.first === first ? longer.rows : first;

  const [isAtEnd, setIsAtEnd] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // The next rows wait while the list is being read again. What is on its way then would no longer fit to its end.
  const canLoadMore = isAtEnd && !load.loading && data?.mayHaveMore;
  useEffect(() => {
    if (!canLoadMore || !first) return;
    const run = new AbortController();
    setProblem(null);

    withinLimit((signal) => fetchPayments(view, ROWS_AT_ONCE, signal, data.payments.at(-1)), run)
      .then((next) => {
        if (run.signal.aborted) return;
        const payments = [...data.payments, ...next];
        wanted.current = Math.max(payments.length, ROWS_AT_ONCE);
        setLonger({ first, rows: { view, payments, mayHaveMore: next.length === ROWS_AT_ONCE } });
        setIsAtEnd(false);
      })
      .catch((error) => {
        if (run.signal.aborted) return;
        setProblem(errorMessage(error));
        setIsAtEnd(false);
      });
    return () => run.abort();
  }, [canLoadMore, first, data, view]);

  const marking = usePaymentChanges(load.reload);
  const record = { title: "Record payment", onPress: () => navigation.navigate("PaymentCreate") };

  function show(newView: PaymentView) {
    wanted.current = ROWS_AT_ONCE;
    setProblem(null);
    setIsAtEnd(false);
    navigation.setParams({ view: newView });
  }

  return (
    <View style={styles.container}>
      <ListHeader title="Payments" action={record} />
      <Choices choices={VIEWS} value={view} onChange={show} />
      <Loaded load={{ ...load, data }}>
        {({ payments, mayHaveMore }) => (
          <FlatList
            data={payments}
            keyExtractor={(payment) => payment.id}
            contentContainerStyle={styles.list}
            // The line above the list already shows that it is loading.
            refreshControl={<RefreshControl refreshing={false} onRefresh={load.reload} tintColor={colors.text} />}
            onEndReached={() => setIsAtEnd(true)}
            // Two screens before the end, so that the next rows are there when the agent arrives.
            onEndReachedThreshold={2}
            ListFooterComponent={
              problem ? (
                <View style={styles.problem}>
                  <Problem message={problem} onRetry={() => setIsAtEnd(true)} />
                </View>
              ) : mayHaveMore ? <Loading /> : null
            }
            ListEmptyComponent={<Empty text={EMPTY_TEXT[view]} action={record} />}
            renderItem={({ item }) => <Row payment={item} marking={marking} />}
          />
        )}
      </Loaded>
      {marking.notice}
    </View>
  );
}

const Row = memo(
  function Row({ payment, marking }: { payment: PaymentWithPolicy; marking: Marking }) {
    const navigation = useAppNavigation<"PaymentList">();
    const { policies: policy, policy_id } = payment;
    return (
      <PaymentRow
        payment={payment}
        client={policy.clients.name}
        marking={marking}
        opens="policy"
        onOpen={() => navigation.navigate("PolicyDetail", { id: policy_id })}
      >
        <Text variant="name">{policy.clients.name}</Text>
        <Text color="dim">{policyLabel(policy)}</Text>
      </PaymentRow>
    );
  },
  (a, b) => a.payment === b.payment && a.marking.savingId === b.marking.savingId,
);

const styles = StyleSheet.create({
  container: { flex: 1 },
  // Room at the end so that the notice never covers the last payment.
  problem: { paddingVertical: 20 },
  list: { ...COLUMN, paddingHorizontal: EDGE, paddingBottom: 88 },
});
