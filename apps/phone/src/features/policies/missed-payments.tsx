import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import { Button } from "@/components/button";
import { Loaded, useLoad } from "@/components/load";
import { Text } from "@/components/text";
import { previewInstalments } from "./instalments";
import { missedInWords } from "./policy-words";

type Props = { policyId: string; onAdd: () => void; isBusy: boolean };

/** Payments of a pause that were not asked for. They can still be added, also long after the policy goes on. */
export function MissedPayments({ policyId, onAdd, isBusy }: Props) {
  const load = useLoad(useCallback((signal: AbortSignal) => previewInstalments({ id: policyId }, signal), [policyId]));
  return (
    <Loaded load={load}>
      {({ missed }) =>
        missed.length > 0 ? (
          <View style={styles.missed}>
            <Text>{missedInWords(missed)}</Text>
            <Button title={missed.length === 1 ? "Add it" : "Add them"} onPress={onAdd} isBusy={isBusy} isQuiet style={styles.add} />
          </View>
        ) : null
      }
    </Loaded>
  );
}

const styles = StyleSheet.create({
  missed: { marginTop: 14, gap: 10 },
  add: { alignSelf: "flex-start" },
});
