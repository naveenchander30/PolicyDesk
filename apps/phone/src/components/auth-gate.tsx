import { useEffect, useState } from "react";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { Button, Text, useTheme } from "react-native-paper";
import { supabase } from "@/lib/supabase";
import { AuthScreen } from "@/screens/auth-screen";
import AppNavigator from "@/navigation/app-navigator";

// Without a connection the library needs almost a minute to report that it could
// not renew an expired session.
const LONGEST_WAIT_MS = 10_000;

type GateState = "checking" | "unreachable" | "signed-in" | "signed-out";

export function AuthGate() {
  const [state, setState] = useState<GateState>("checking");
  const theme = useTheme();

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // INITIAL_SESSION has no session either when nobody is signed in or when the
      // server could not be reached. Only getSession() below tells which it is.
      if (event !== "INITIAL_SESSION") {
        setState(session ? "signed-in" : "signed-out");
      }
    });

    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (state !== "checking") return;

    // The answer can arrive late. If an event has decided by then, it is newer.
    function settle(next: GateState) {
      setState((current) => (current === "signed-in" || current === "signed-out" ? current : next));
    }

    supabase.auth.getSession().then(
      ({ data, error }) => settle(data.session ? "signed-in" : error ? "unreachable" : "signed-out"),
      () => settle("unreachable"),
    );

    const timer = setTimeout(() => settle("unreachable"), LONGEST_WAIT_MS);
    return () => clearTimeout(timer);
  }, [state]);

  if (state === "signed-in") return <AppNavigator />;
  if (state === "signed-out") return <AuthScreen />;

  return (
    <View style={[styles.center, { backgroundColor: theme.colors.background }]}>
      {state === "checking" ? (
        <ActivityIndicator accessibilityLabel="Loading" color={theme.colors.primary} />
      ) : (
        <>
          <Text variant="bodyLarge" accessibilityRole="alert" style={styles.message}>
            Could not reach PolicyDesk. Check your connection.
          </Text>
          <Button mode="contained" onPress={() => setState("checking")}>
            Try again
          </Button>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: "center", alignItems: "center", gap: 16, padding: 24 },
  message: { textAlign: "center" },
});
