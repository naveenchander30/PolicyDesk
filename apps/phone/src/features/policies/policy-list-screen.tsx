import { memo, type ComponentProps } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { Choices, Empty, ListHeader } from "@/components/list-parts";
import { Loaded, useLoad } from "@/components/load";
import { Text } from "@/components/text";
import { formatRupees } from "@policydesk/shared/money";
import { TEXTS } from "@policydesk/shared/texts";
import { useAppNavigation, useAppRoute } from "@/navigation/routes";
import { COLUMN, EDGE, useColors } from "@/theme";
import { fetchPolicies } from "./policy.queries";
import { RenewalList } from "./renewal-list";
import { policyLabel } from "./policy-label";
import type { Policy, PolicyWithDetails } from "./policy.types";

const FILTERS: { label: string; value: Policy["status"] | "ending" | undefined }[] = [
  { label: "All", value: undefined },
  { label: TEXTS.policyStatus.active, value: "active" },
  { label: TEXTS.policyStatus.inactive, value: "inactive" },
  { label: "Ending", value: "ending" },
];

export default function PolicyListScreen() {
  const navigation = useAppNavigation<"PolicyList">();
  const status = useAppRoute<"PolicyList">().params?.status;
  const add = { title: "Add policy", onPress: () => navigation.navigate("PolicyCreate") };

  return (
    <View style={styles.container}>
      <ListHeader title="Policies" action={add} />
      <Choices choices={FILTERS} value={status} onChange={(status) => navigation.setParams({ status })} />
      {status === "ending" ? <RenewalList /> : <PolicyList status={status} add={add} />}
    </View>
  );
}

function PolicyList({ status, add }: { status?: Policy["status"]; add: ComponentProps<typeof ListHeader>["action"] }) {
  const load = useLoad(fetchPolicies);
  const colors = useColors();
  return (
    <Loaded load={load}>
      {(policies) => (
        <FlatList
          data={status ? policies.filter((policy) => policy.status === status) : policies}
          keyExtractor={(policy) => policy.id}
          contentContainerStyle={styles.list}
          // The line above the list already shows that it is loading.
          refreshControl={<RefreshControl refreshing={false} onRefresh={load.reload} tintColor={colors.text} />}
          ListEmptyComponent={
            policies.length > 0 ? (
              <Empty text="No policies match this filter" />
            ) : (
              <Empty text="No policies yet" action={add} />
            )
          }
          renderItem={({ item }) => <PolicyRow policy={item} />}
        />
      )}
    </Loaded>
  );
}

const PolicyRow = memo(function PolicyRow({ policy }: { policy: PolicyWithDetails }) {
  const navigation = useAppNavigation<"PolicyList">();
  const colors = useColors();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => navigation.navigate("PolicyDetail", { id: policy.id })}
      style={({ pressed }) => [styles.row, { borderBottomColor: colors.rule }, pressed && { backgroundColor: colors.panel }]}
    >
      <View style={styles.facts}>
        <Text variant="name">{policy.clients.name}</Text>
        <Text color="dim">{`${policyLabel(policy)}, premium ${formatRupees(policy.premium_amount)}`}</Text>
      </View>
      <Text variant="quiet" color="dim">{TEXTS.policyStatus[policy.status]}</Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { ...COLUMN, paddingBottom: 24 },
  row: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 14,
    minHeight: 72,
    paddingHorizontal: EDGE,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  facts: { flex: 1, gap: 1 },
});
