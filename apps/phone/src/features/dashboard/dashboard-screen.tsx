import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Button, Card, Chip, Snackbar, Text, useTheme } from "react-native-paper";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Loaded, useLoad } from "@/components/load";
import { errorMessage } from "@policydesk/shared/errors";
import { signOut } from "@/lib/supabase";
import { useAppNavigation } from "@/navigation/routes";
import { fetchDashboardStats } from "./dashboard.queries";

type Stats = Awaited<ReturnType<typeof fetchDashboardStats>>;

export default function DashboardScreen() {
  const navigation = useAppNavigation<"DashboardHome">();
  const load = useLoad(fetchDashboardStats);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutProblem, setSignOutProblem] = useState("");
  const { colors } = useTheme();

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutProblem("");
    try {
      await signOut();
    } catch (error) {
      setSignOutProblem(`You are still signed in. ${errorMessage(error)}`);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        // The bar above the numbers already shows that they are loading.
        refreshControl={<RefreshControl refreshing={false} onRefresh={load.reload} tintColor={colors.primary} />}
      >
        <Text variant="headlineMedium" style={[styles.title, { color: colors.onBackground }]}>Dashboard</Text>
        <Loaded load={load}>{(stats) => <StatCards stats={stats} />}</Loaded>

        <View style={styles.quickActions}>
          <Chip icon="account-plus" mode="outlined" onPress={() => navigation.navigate("ClientCreate")}>Add Client</Chip>
          <Chip icon="currency-inr" mode="outlined" onPress={() => navigation.navigate("PaymentCreate")}>Record Payment</Chip>
          <Chip
            icon="file-document"
            mode="outlined"
            onPress={() => navigation.navigate("Policies", { screen: "PolicyList", pop: true })}
          >
            View Policies
          </Chip>
        </View>

        <Button
          mode="outlined"
          onPress={handleSignOut}
          loading={signingOut}
          disabled={signingOut}
          style={{ borderColor: colors.error }}
          textColor={colors.error}
        >
          Sign Out
        </Button>
      </ScrollView>
      <Snackbar visible={signOutProblem !== ""} onDismiss={() => setSignOutProblem("")}>
        {signOutProblem}
      </Snackbar>
    </View>
  );
}

function StatCards({ stats }: { stats: Stats }) {
  const navigation = useAppNavigation<"DashboardHome">();
  const { colors } = useTheme();

  // `pop` returns to the list if a record or a form is open on top of it in that tab.
  const cards = [
    {
      label: "Overdue payments",
      value: stats.overdue,
      icon: "alert-circle-outline",
      color: colors.error,
      open: () => navigation.navigate("Payments", { screen: "PaymentList", params: { view: "overdue" }, pop: true }),
    },
    {
      label: "Pending payments",
      value: stats.pending,
      icon: "clock-outline",
      color: colors.tertiaryContainer,
      open: () => navigation.navigate("Payments", { screen: "PaymentList", params: { view: "unpaid" }, pop: true }),
    },
    {
      label: "Paid this month",
      value: stats.paidThisMonth,
      icon: "currency-inr",
      color: colors.tertiary,
      open: () => navigation.navigate("Payments", { screen: "PaymentList", params: { view: "paid" }, pop: true }),
    },
    {
      label: "Clients",
      value: stats.clients,
      icon: "account-group",
      color: colors.primary,
      open: () => navigation.navigate("Clients", { screen: "ClientList", pop: true }),
    },
    {
      label: "Active policies",
      value: stats.activePolicies,
      icon: "file-document",
      color: colors.secondary,
      open: () => navigation.navigate("Policies", { screen: "PolicyList", params: { status: "active" }, pop: true }),
    },
  ] as const;

  const fadeAnims = useRef(cards.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    Animated.stagger(100, fadeAnims.map((anim) =>
      Animated.timing(anim, { toValue: 1, duration: 400, useNativeDriver: true })
    )).start();
  }, []);

  return (
    <View style={styles.grid}>
      {cards.map((card, i) => (
        <Animated.View key={card.label} style={{ opacity: fadeAnims[i], transform: [{ translateY: fadeAnims[i].interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${card.label}: ${card.value}`} onPress={card.open}>
            <Card style={[styles.card, { backgroundColor: colors.surface, borderLeftColor: card.color }]}>
              <Card.Content>
                <View style={styles.cardHeader}>
                  <MaterialCommunityIcons name={card.icon} size={20} color={card.color} />
                  <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{card.label}</Text>
                </View>
                <Text variant="headlineLarge" style={{ color: card.color, fontWeight: "700" }}>{card.value}</Text>
              </Card.Content>
            </Card>
          </Pressable>
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 16 },
  title: { fontWeight: "800" },
  grid: { gap: 12 },
  card: { borderLeftWidth: 4 },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  quickActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
