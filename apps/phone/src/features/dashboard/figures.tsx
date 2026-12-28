import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Text } from "@/components/text";
import { useAppNavigation } from "@/navigation/routes";
import { COLUMN, EDGE, useColors } from "@/theme";
import type { Today } from "./today.queries";

/** The five figures of the whole book, each leading to its list. */
export function Figures({ stats }: { stats: Today["stats"] }) {
  const navigation = useAppNavigation<"TodayHome">();
  const colors = useColors();
  // Five columns have no room for large letters, so each figure then gets a line of its own.
  const isStacked = useWindowDimensions().fontScale > 1.15;

  // `pop` returns to the list if a record or a form is open on top of it in that tab.
  const payments = (view: "overdue" | "unpaid" | "paid") => () =>
    navigation.navigate("Payments", { screen: "PaymentList", params: { view }, pop: true });

  const figures = [
    { label: "Overdue payments", value: stats.overdue, open: payments("overdue") },
    { label: "Pending payments", value: stats.pending, open: payments("unpaid") },
    { label: "Paid this month", value: stats.paidThisMonth, open: payments("paid") },
    { label: "Clients", value: stats.clients, open: () => navigation.navigate("Clients", { screen: "ClientList", pop: true }) },
    {
      label: "Active policies",
      value: stats.activePolicies,
      open: () => navigation.navigate("Policies", { screen: "PolicyList", params: { status: "active" }, pop: true }),
    },
  ];

  return (
    <View style={[styles.figures, isStacked && styles.stacked]}>
      {figures.map(({ label, value, open }) => (
        <Pressable
          key={label}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${value}`}
          onPress={open}
          style={({ pressed }) => [
            isStacked ? styles.line : styles.column,
            { borderColor: colors.rule },
            pressed && { backgroundColor: colors.panel },
          ]}
        >
          <Text variant="amount">{value.toLocaleString("en-IN")}</Text>
          <Text variant="small" color="dim" style={!isStacked && styles.label}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  figures: { ...COLUMN, flexDirection: "row", paddingHorizontal: EDGE },
  stacked: { flexDirection: "column" },
  column: { flex: 1, minHeight: 78, paddingRight: 6, paddingTop: 14, paddingBottom: 12, borderBottomWidth: 1 },
  line: {
    minHeight: 48,
    paddingVertical: 8,
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1,
  },
  label: { fontSize: 12.5, lineHeight: 16 },
});
