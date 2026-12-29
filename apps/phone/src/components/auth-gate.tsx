import { useEffect, useState, type ReactNode } from "react";
import { View, StyleSheet } from "react-native";
import { supabase } from "@/lib/supabase";
import { AuthScreen } from "@/screens/auth-screen";
import AppNavigator from "@/navigation/app-navigator";
import { EDGE, useColors } from "@/theme";
import { Loading } from "./loading";
import { Problem } from "./problem";

// Without a connection the library needs almost a minute to report that it could
// not renew an expired session.
const LONGEST_WAIT_MS = 10_000;

type GateState = "checking" | "unreachable" | "signed-in" | "signed-out";

type Props = {
  /** Shown below the login form: which server this is, and the way to another one. */
  server?: ReactNode;
};

export function AuthGate({ server }: Props) {
  const [state, setState] = useState<GateState>("checking");
  const colors = useColors();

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
  if (state === "signed-out") return <AuthScreen server={server} />;

  return (
    <View style={[styles.center, { backgroundColor: colors.ground }]}>
      {state === "checking" ? (
        <Loading />
      ) : (
        <Problem
          message="Could not reach PolicyDesk. Check your connection."
          onRetry={() => setState("checking")}
        />
      )}
      {state === "unreachable" ? server : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: "center", padding: EDGE, gap: 24 },
});
