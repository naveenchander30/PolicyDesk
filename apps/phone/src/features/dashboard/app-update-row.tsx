import { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import type { AppRelease } from "@policydesk/shared/app-release";
import { errorMessage } from "@policydesk/shared/errors";
import { Button } from "@/components/button";
import { Problem } from "@/components/problem";
import { Text } from "@/components/text";
import { findUpdate, installUpdate } from "@/lib/app-update";
import { useColors } from "@/theme";

const LOOK_AGAIN_MS = 6 * 60 * 60 * 1000;

/** Looks for a new version when the app opens, and when it comes back after some hours. Nobody has to know when that fails. */
function useAppUpdate() {
  const [update, setUpdate] = useState<AppRelease | null>(null);
  const lookedAt = useRef(0);

  useEffect(() => {
    let isGone = false;
    async function look() {
      if (Date.now() - lookedAt.current < LOOK_AGAIN_MS) return;
      lookedAt.current = Date.now();
      try {
        const found = await findUpdate();
        if (!isGone) setUpdate(found);
      } catch {
        // The next time that the app comes back is soon enough.
        lookedAt.current = 0;
      }
    }
    look();
    const appState = AppState.addEventListener("change", (now) => {
      if (now === "active") look();
    });
    return () => {
      isGone = true;
      appState.remove();
    };
  }, []);

  return update;
}

/** One line on Today about a new version of this app. Nothing at all when there is none. */
export function AppUpdateRow() {
  const update = useAppUpdate();
  const colors = useColors();
  const [part, setPart] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  if (!update) return null;

  async function install() {
    setProblem("");
    setPart(0);
    try {
      await installUpdate(update!, setPart);
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setPart(null);
    }
  }

  if (problem) {
    return (
      <View style={styles.problem}>
        <Problem message={problem} onRetry={install} />
      </View>
    );
  }
  return (
    <View style={[styles.row, { borderBottomColor: colors.rule }]}>
      <View style={styles.text}>
        <Text variant="name">{`PolicyDesk ${update.version} is ready`}</Text>
        <Text variant="quiet" color="dim">
          {part === null ? `${Math.ceil(update.size / 1_000_000)} MB. You stay signed in.` : `Downloading, ${Math.floor(part * 100)}%`}
        </Text>
      </View>
      <Button title="Update" onPress={install} isBusy={part !== null} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, borderBottomWidth: 1 },
  text: { flex: 1 },
  problem: { paddingTop: 20 },
});
