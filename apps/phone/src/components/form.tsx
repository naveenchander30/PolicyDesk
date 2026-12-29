import { type ReactNode, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { errorMessage } from "@policydesk/shared/errors";
import { ChangedMeanwhile } from "@policydesk/shared/safe-save";
import { TEXTS } from "@policydesk/shared/texts";
import { withinLimit } from "@/lib/within-limit";
import { COLUMN, EDGE } from "@/theme";
import { Button } from "./button";
import { KeyboardSpace } from "./keyboard-space";
import { useNotices } from "./notices";
import { Problem } from "./problem";

type Props<Row> = {
  saveLabel: string;
  /** Checks and saves what was entered. Whatever it throws is shown above the button. */
  onSave: (signal: AbortSignal) => Promise<void>;
  /** Puts what was changed elsewhere into the form, when that has stopped a save. */
  onLoad?: (change: ChangedMeanwhile<Row>) => void;
  /** For a form that is not a screen of its own. */
  onSaved?: () => void;
  /** What else can be done, below the button. */
  below?: ReactNode;
  children: ReactNode;
};

const CHANGED_AFTER_CLOSING = "Nothing was saved, because somebody has changed the same record in the meantime.";

/** A form that closes once it is saved, also when the agent has gone to another tab in the meantime. */
export function Form<Row>({ saveLabel, onSave, onLoad, onSaved, below, children }: Props<Row>) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const isOpen = useRef(true);
  const { show } = useNotices();
  const navigation = useNavigation();
  const { key } = useRoute();

  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  async function handleSave() {
    setSaving(true);
    setProblem(null);
    try {
      await withinLimit(onSave);
      // The agent may have closed the form while it was saving. Going back again would then skip a screen.
      if (onSaved) onSaved();
      else if (navigation.getState()?.routes.at(-1)?.key === key) navigation.goBack();
    } catch (error) {
      setProblem(error);
      // Nobody would see it in the form any more.
      if (!isOpen.current) {
        const why = error instanceof ChangedMeanwhile ? CHANGED_AFTER_CLOSING : errorMessage(error);
        show({ text: `The form was closed while it was saving. ${why}` });
      }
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
        {problem ? (
          <Problem
            message={errorMessage(problem)}
            retryLabel={TEXTS.saving.load}
            onRetry={
              onLoad && problem instanceof ChangedMeanwhile
                ? () => {
                    onLoad(problem);
                    setProblem(null);
                  }
                : undefined
            }
          />
        ) : null}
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
