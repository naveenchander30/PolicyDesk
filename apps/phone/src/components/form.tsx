import { type ReactNode, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { Button } from "react-native-paper";
import { useNavigation, useRoute } from "@react-navigation/native";
import { errorMessage } from "@policydesk/shared/errors";
import { withinLimit } from "@/lib/within-limit";
import { Problem } from "./problem";

type Props = {
  saveLabel: string;
  /** Checks and saves what was entered. Whatever it throws is shown above the button. */
  onSave: (signal: AbortSignal) => Promise<void>;
  children: ReactNode;
};

/** A form that closes once it is saved, also when the agent has gone to another tab in the meantime. */
export function Form({ saveLabel, onSave, children }: Props) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const navigation = useNavigation();
  const { key } = useRoute();

  async function handleSave() {
    setSaving(true);
    setProblem(null);
    try {
      await withinLimit(onSave);
      // The agent may have closed the form while it was saving. Going back again would then skip a screen.
      if (navigation.getState()?.routes.at(-1)?.key === key) navigation.goBack();
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {children}
      {problem ? <Problem message={problem} /> : null}
      <Button mode="contained" onPress={handleSave} loading={saving} disabled={saving}>
        {saveLabel}
      </Button>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
});
