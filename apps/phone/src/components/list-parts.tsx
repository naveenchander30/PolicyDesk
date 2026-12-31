import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useInsets } from "@/lib/insets";
import { COLUMN, EDGE, useColors } from "@/theme";
import { Button } from "./button";
import { EmptyRing } from "./rosette";
import { Text } from "./text";

type Action = { title: string; onPress: () => void };

/** The name of a list and the one thing that can be added to it, if there is one. */
export function ListHeader({ title, action }: { title: string; action?: Action }) {
  const { top } = useInsets();
  return (
    <View style={[styles.header, { paddingTop: top + 18 }]}>
      <Text variant="title" accessibilityRole="header" maxFontSizeMultiplier={1.4}>{title}</Text>
      {action ? <Button {...action} /> : null}
    </View>
  );
}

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
export function Empty({ text, action, children }: { text: string; action?: Action; children?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <EmptyRing size={104} />
      <Text variant="name" style={styles.centered}>{text}</Text>
      {children}
      {action ? <Button {...action} /> : null}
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
  header: {
    ...COLUMN,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: EDGE,
    paddingBottom: 6,
  },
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
