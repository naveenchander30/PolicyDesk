import { type ReactNode, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { errorMessage } from "@policydesk/shared/errors";
import { withinLimit } from "@/lib/within-limit";
import { COLUMN, EDGE } from "@/theme";
import { Button } from "./button";
import { KeyboardSpace } from "./keyboard-space";
import { Problem } from "./problem";

type Props = {
  saveLabel: string;
  /** Checks and saves what was entered. Whatever it throws is shown above the button. */
  onSave: (signal: AbortSignal) => Promise<void>;
  /** For a form that is not a screen of its own. */
  onSaved?: () => void;
  /** What else can be done, below the button. */
  below?: ReactNode;
  children: ReactNode;
};

/** A form that closes once it is saved, also when the agent has gone to another tab in the meantime. */
export function Form({ saveLabel, onSave, onSaved, below, children }: Props) {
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
      if (onSaved) onSaved();
      else if (navigation.getState()?.routes.at(-1)?.key === key) navigation.goBack();
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardSpace>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {children}
        {problem ? <Problem message={problem} /> : null}
        <Button title={saveLabel} onPress={handleSave} isBusy={saving} style={styles.save} />
        {below}
      </ScrollView>
    </KeyboardSpace>
  );
}

const styles = StyleSheet.create({
  content: { ...COLUMN, padding: EDGE, paddingBottom: 40, gap: 20 },
  save: { marginTop: 4 },
});
