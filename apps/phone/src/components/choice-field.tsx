import { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, View } from "react-native";
import { useInsets } from "@/lib/insets";
import { COLUMN, EDGE, useColors } from "@/theme";
import { Button } from "./button";
import { FieldButton } from "./field-button";
import { KeyboardSpace } from "./keyboard-space";
import { SearchField } from "./search-field";
import { Text } from "./text";

type Choice = {
  id: string;
  label: string;
  /** Tells apart choices with the same label. */
  detail?: string;
};

type Props = {
  label: string;
  choices: Choice[];
  /** Shown when there is nothing to choose from. */
  emptyText: string;
  value: string;
  onChange: (id: string) => void;
  /** For a handful of choices: keeps their order and needs no search. */
  isShort?: boolean;
};

/** Chooses one record from a list that can be hundreds long. */
export function ChoiceField({ label, choices, emptyText, value, onChange, isShort = false }: Props) {
  const [open, setOpen] = useState(false);
  const chosen = choices.find((choice) => choice.id === value);

  if (choices.length === 0) {
    return <Text color="dim">{emptyText}</Text>;
  }

  function choose(id: string) {
    onChange(id);
    setOpen(false);
  }

  return (
    <>
      <FieldButton
        label={label}
        value={chosen?.label ?? ""}
        detail={chosen?.detail}
        icon="down"
        onPress={() => setOpen(true)}
      />
      <Modal
        visible={open}
        animationType="slide"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setOpen(false)}
      >
        <ChoiceList title={label} choices={choices} isShort={isShort} onChoose={choose} onClose={() => setOpen(false)} />
      </Modal>
    </>
  );
}

type ListProps = {
  title: string;
  choices: Choice[];
  isShort: boolean;
  onChoose: (id: string) => void;
  onClose: () => void;
};

function ChoiceList({ title, choices, isShort, onChoose, onClose }: ListProps) {
  const [search, setSearch] = useState("");
  const colors = useColors();
  const insets = useInsets();
  const sorted = useMemo(
    () => (isShort ? choices : [...choices].sort((a, b) => a.label.localeCompare(b.label))),
    [choices, isShort],
  );

  const words = search.toLowerCase().split(/\s+/);
  const matches = sorted.filter(({ label, detail = "" }) => {
    const text = `${label} ${detail}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });

  return (
    <View style={[styles.sheet, { backgroundColor: colors.ground, paddingTop: insets.top }]}>
      <KeyboardSpace>
        <View style={styles.head}>
          <Text variant="heading" accessibilityRole="header" style={styles.title}>{title}</Text>
          <Button title="Close" onPress={onClose} isQuiet />
        </View>
        {isShort ? null : <SearchField label="Search" placeholder="Search" value={search} onChange={setSearch} />}
        <FlatList
          data={matches}
          keyExtractor={(choice) => choice.id}
          contentContainerStyle={{ paddingBottom: insets.bottom + EDGE }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          ListEmptyComponent={<Text color="dim" style={styles.empty}>Nothing matches your search</Text>}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => onChoose(item.id)}
              style={({ pressed }) => [
                styles.choice,
                { borderBottomColor: colors.rule },
                pressed && { backgroundColor: colors.panel },
              ]}
            >
              <Text variant="name">{item.label}</Text>
              {item.detail ? <Text variant="quiet" color="dim">{item.detail}</Text> : null}
            </Pressable>
          )}
        />
      </KeyboardSpace>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  head: { ...COLUMN, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: EDGE, paddingTop: 12 },
  title: { flex: 1 },
  choice: { ...COLUMN, minHeight: 56, justifyContent: "center", paddingHorizontal: EDGE, paddingVertical: 12, borderBottomWidth: 1 },
  empty: { padding: 32, textAlign: "center" },
});
