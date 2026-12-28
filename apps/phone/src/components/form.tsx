import { type ReactNode, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { Button } from "react-native-paper";
import { useNavigation } from "@react-navigation/native";
import { errorMessage } from "@/lib/errors";
import { Problem } from "./problem";

type Props = {
  saveLabel: string;
  /** Checks and saves what was entered. Whatever it throws is shown above the button. */
  onSave: () => Promise<void>;
  children: ReactNode;
};

/** A form that returns to the previous screen once it is saved. */
export function Form({ saveLabel, onSave, children }: Props) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const navigation = useNavigation();

  async function handleSave() {
    setSaving(true);
    setProblem(null);
    try {
      await onSave();
      // The agent may have left while it was saving. Going back again would then skip a screen.
      if (navigation.isFocused()) navigation.goBack();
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
