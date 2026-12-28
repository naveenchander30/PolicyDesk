import { StyleSheet, View } from "react-native";
import { Icon, Text, TouchableRipple, useTheme } from "react-native-paper";

type Props = {
  label: string;
  value: string;
  detail?: string;
  icon: string;
  onPress: () => void;
};

/** Looks like a text field, and opens something to choose from. */
export function FieldButton({ label, value, detail, icon, onPress }: Props) {
  const { colors, roundness } = useTheme();

  return (
    <TouchableRipple
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value || "not chosen"}`}
      onPress={onPress}
      style={[styles.field, { borderColor: colors.outline, borderRadius: roundness }]}
    >
      <View style={styles.row}>
        <View style={styles.text}>
          <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{label}</Text>
          <Text variant="bodyLarge" style={{ color: colors.onSurface }}>{value || "Choose"}</Text>
          {detail ? <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{detail}</Text> : null}
        </View>
        <Icon source={icon} size={24} color={colors.onSurfaceVariant} />
      </View>
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  field: { borderWidth: 1, paddingHorizontal: 14, paddingVertical: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { flex: 1 },
});
