import { useMemo, useState } from "react";
import { FlatList, Modal, StyleSheet, View } from "react-native";
import { Appbar, List, Searchbar, Text, useTheme } from "react-native-paper";
import { FieldButton } from "./field-button";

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
};

/** Chooses one record from a list that can be hundreds long. */
export function ChoiceField({ label, choices, emptyText, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const { colors } = useTheme();
  const chosen = choices.find((choice) => choice.id === value);

  if (choices.length === 0) {
    return <Text style={{ color: colors.onSurfaceVariant }}>{emptyText}</Text>;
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
        icon="menu-down"
        onPress={() => setOpen(true)}
      />
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <ChoiceList title={label} choices={choices} onChoose={choose} onClose={() => setOpen(false)} />
      </Modal>
    </>
  );
}

type ListProps = {
  title: string;
  choices: Choice[];
  onChoose: (id: string) => void;
  onClose: () => void;
};

function ChoiceList({ title, choices, onChoose, onClose }: ListProps) {
  const [search, setSearch] = useState("");
  const { colors } = useTheme();
  const sorted = useMemo(() => [...choices].sort((a, b) => a.label.localeCompare(b.label)), [choices]);

  const words = search.toLowerCase().split(/\s+/);
  const matches = sorted.filter(({ label, detail = "" }) => {
    const text = `${label} ${detail}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });

  return (
    <View style={[styles.sheet, { backgroundColor: colors.background }]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={onClose} />
        <Appbar.Content title={title} />
      </Appbar.Header>
      <Searchbar placeholder="Search" value={search} onChangeText={setSearch} style={styles.search} />
      <FlatList
        data={matches}
        keyExtractor={(choice) => choice.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={<Text style={styles.empty}>Nothing matches your search</Text>}
        renderItem={({ item }) => (
          <List.Item
            title={item.label}
            titleNumberOfLines={3}
            description={item.detail}
            onPress={() => onChoose(item.id)}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  search: { margin: 16 },
  // Room at the end for the bar at the bottom of the phone's screen.
  list: { paddingBottom: 48 },
  empty: { padding: 24, textAlign: "center" },
});
