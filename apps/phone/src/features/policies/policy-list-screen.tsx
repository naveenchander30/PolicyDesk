import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { Button, Card, Chip, FAB, Text, useTheme } from "react-native-paper";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Loaded, useLoad } from "@/components/load";
import { formatRupees } from "@policydesk/shared/money";
import { useAppNavigation, useAppRoute } from "@/navigation/routes";
import { fetchPolicies } from "./policy.queries";
import { policyLabel } from "./policy-label";

const FILTERS = [
  { label: "All", status: undefined },
  { label: "Active", status: "active" },
  { label: "Inactive", status: "inactive" },
] as const;

export default function PolicyListScreen() {
  const navigation = useAppNavigation<"PolicyList">();
  const status = useAppRoute<"PolicyList">().params?.status;
  const load = useLoad(fetchPolicies);
  const { colors } = useTheme();

  return (
    <View style={styles.container}>
      <View style={styles.filters}>
        {FILTERS.map((filter) => (
          <Chip
            key={filter.label}
            selected={status === filter.status}
            onPress={() => navigation.setParams({ status: filter.status })}
          >
            {filter.label}
          </Chip>
        ))}
      </View>
      <Loaded load={load}>
        {(policies) => (
          <FlatList
            data={status ? policies.filter((policy) => policy.status === status) : policies}
            keyExtractor={(policy) => policy.id}
            contentContainerStyle={styles.list}
            // The bar above the list already shows that it is loading.
            refreshControl={<RefreshControl refreshing={false} onRefresh={load.reload} tintColor={colors.primary} />}
            ListEmptyComponent={
              <View style={styles.empty}>
                <MaterialCommunityIcons name="file-document-outline" size={64} color={colors.outline} />
                <Text style={{ color: colors.onSurfaceVariant }}>
                  {policies.length > 0 ? "No policies match this filter" : "No policies yet"}
                </Text>
                {policies.length === 0 ? (
                  <Button mode="contained" onPress={() => navigation.navigate("PolicyCreate")}>Add Policy</Button>
                ) : null}
              </View>
            }
            renderItem={({ item }) => (
              <Card
                style={{ backgroundColor: colors.surface }}
                onPress={() => navigation.navigate("PolicyDetail", { id: item.id })}
              >
                <Card.Content>
                  <Text variant="titleMedium" style={{ color: colors.onSurface }}>{item.clients.name}</Text>
                  <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>
                    {policyLabel(item)}, premium {formatRupees(item.premium_amount)}
                  </Text>
                  <Text variant="bodySmall" style={{ color: item.status === "active" ? colors.primary : colors.error }}>
                    {item.status === "active" ? "Active" : "Inactive"}
                  </Text>
                </Card.Content>
              </Card>
            )}
          />
        )}
      </Loaded>
      <FAB
        icon="plus"
        accessibilityLabel="Add Policy"
        style={[styles.fab, { backgroundColor: colors.primary }]}
        color={colors.onPrimary}
        onPress={() => navigation.navigate("PolicyCreate")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  filters: { flexDirection: "row", padding: 8, gap: 8 },
  // Room at the end so that the round button never covers the last policy.
  list: { padding: 8, paddingBottom: 88, gap: 8 },
  empty: { alignItems: "center", padding: 48, gap: 16 },
  fab: { position: "absolute", right: 16, bottom: 16 },
});
