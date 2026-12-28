import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useColors } from "@/theme";
import { Icon } from "./icon";
import { Text } from "./text";

type Props = {
  label: string;
  value: string;
  detail?: string;
  icon: ComponentProps<typeof Icon>["name"];
  onPress: () => void;
};

/** Looks like a text field, and opens something to choose from. */
export function FieldButton({ label, value, detail, icon, onPress }: Props) {
  const colors = useColors();

  return (
    <View style={styles.field}>
      <Text variant="strong" aria-hidden>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value || "not chosen"}`}
        onPress={onPress}
        style={({ pressed }) => [styles.box, { borderColor: colors.dim }, pressed && { backgroundColor: colors.panel }]}
      >
        <View style={styles.text}>
          <Text color={value ? "text" : "dim"} style={styles.value}>{value || "Choose"}</Text>
          {detail ? <Text variant="small" color="dim">{detail}</Text> : null}
        </View>
        <Icon name={icon} color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  box: {
    minHeight: 50,
    margin: 1,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  text: { flex: 1 },
  value: { fontSize: 17 },
});
