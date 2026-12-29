import { type ReactNode, useCallback, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { errorMessage } from "@policydesk/shared/errors";
import { withinLimit } from "@/lib/within-limit";
import { COLUMN, EDGE } from "@/theme";
import { Loading, LoadingLine } from "./loading";
import { Problem } from "./problem";

export type Load<T> = State<T> & { reload: () => Promise<void> };

/** How to read each screen again that the agent has open now. */
const openScreens = new Set<() => Promise<void>>();

/** Brings what the agent is looking at up to date, which may be another screen than when something was saved. */
export const reloadOpenScreens = async () => void (await Promise.all([...openScreens].map((reload) => reload())));

type State<T> = { data?: T; error?: unknown; loading: boolean };

/**
 * Runs `load` when the screen opens, when the agent comes back to it or to the app, and when `load` itself changes.
 * The previous result stays available until a newer one has arrived.
 */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>): Load<T> {
  const [state, setState] = useState<State<T>>({ loading: true });
  const currentLoad = useRef(load);
  const latestRun = useRef<AbortController>(null);

  const reload = useCallback(async () => {
    latestRun.current?.abort();
    const run = new AbortController();
    latestRun.current = run;
    setState(({ data }) => ({ data, loading: true }));

    let result: Pick<State<T>, "data" | "error">;
    try {
      result = { data: await withinLimit(currentLoad.current, run) };
    } catch (error) {
      result = { error };
    }

    // An older request that answers late must not replace what a newer one brought.
    if (run === latestRun.current) {
      setState(({ data }) => ({ data, ...result, loading: false }));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      currentLoad.current = load;
      openScreens.add(reload);
      reload();

      // The app may have been in the background for days: other payments are overdue by then.
      const appState = AppState.addEventListener("change", (state) => {
        if (state === "active") reload();
      });
      return () => {
        openScreens.delete(reload);
        appState.remove();
      };
    }, [load, reload]),
  );

  return { ...state, reload };
}

/** Shows what `useLoad` has: that it is loading, the result, or why there is none and a way to try again. */
export function Loaded<T>({ load, children }: { load: Load<T>; children: (data: T) => ReactNode }) {
  const { data, error, loading, reload } = load;
  const hasData = data !== undefined;

  return (
    <>
      <View style={styles.line}>{loading && hasData ? <LoadingLine /> : null}</View>
      {error !== undefined ? (
        <View style={styles.problem}>
          <Problem message={errorMessage(error)} onRetry={reload} />
        </View>
      ) : null}
      {hasData ? children(data) : null}
      {loading && !hasData ? <Loading /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  // Always there, so that nothing moves when the line comes and goes.
  line: { height: 2 },
  problem: { ...COLUMN, padding: EDGE },
});
