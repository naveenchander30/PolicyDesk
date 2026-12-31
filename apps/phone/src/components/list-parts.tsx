import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { COLUMN, EDGE, useColors } from "@/theme";
import { EmptyRing } from "./rosette";
import { Text } from "./text";

type ChoicesProps<T> = { choices: { value: T; label: string }[]; value: T; onChange: (value: T) => void };

/** Switches between parts of a list. */
export function Choices<T>({ choices, value, onChange }: ChoicesProps<T>) {
  const colors = useColors();
  return (
    <View style={[styles.choices, { borderBottomColor: colors.text }]}>
      {choices.map((choice) => {
        const isChosen = choice.value === value;
        return (
          <Pressable
            key={choice.label}
            accessibilityRole="button"
            accessibilityState={{ selected: isChosen }}
            onPress={() => onChange(choice.value)}
            style={[styles.choice, { borderBottomColor: isChosen ? colors.text : "transparent" }]}
          >
            <Text variant="strong" color={isChosen ? "text" : "dim"}>{choice.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** In place of a list that has nothing in it. */
export function Empty({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <EmptyRing size={104} />
      <Text variant="name" style={styles.centered}>{text}</Text>
      {children}
    </View>
  );
}

/** A heading with a strong line below it, and a quiet fact next to it. */
export function GroupHeading({ title, fact }: { title: string; fact?: string }) {
  const colors = useColors();
  return (
    <View style={[styles.group, { borderBottomColor: colors.text }]}>
      <Text variant="heading" accessibilityRole="header">{title}</Text>
      {fact ? <Text variant="quiet" color="dim" style={styles.fact}>{fact}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  choices: { ...COLUMN, flexDirection: "row", gap: 24, paddingHorizontal: EDGE, borderBottomWidth: 1.5 },
  choice: { minHeight: 46, minWidth: 44, justifyContent: "center", borderBottomWidth: 4, paddingTop: 4 },
  empty: { ...COLUMN, alignItems: "center", paddingHorizontal: 32, paddingVertical: 48, gap: 18 },
  centered: { textAlign: "center" },
  group: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: 12,
    paddingTop: 30,
    paddingBottom: 9,
    borderBottomWidth: 1.5,
  },
  fact: { fontSize: 18 },
});
