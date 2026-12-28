import { StyleSheet, Switch, View } from "react-native";
import { useColors } from "@/theme";
import { Text } from "./text";

type Props = { label: string; value: boolean; onChange: (value: boolean) => void; hint?: string };

export function SwitchField({ label, value, onChange, hint }: Props) {
  const colors = useColors();
  return (
    <View>
      <View style={styles.row}>
        <Text variant="strong" style={styles.label}>{label}</Text>
        <Switch
          accessibilityLabel={label}
          accessibilityHint={hint}
          value={value}
          onValueChange={onChange}
          trackColor={{ false: colors.rule, true: colors.dim }}
          thumbColor={value ? colors.text : colors.dim}
          // In a browser the thumb of a switch that is on has a colour of its own.
          {...{ activeThumbColor: colors.text }}
          ios_backgroundColor={colors.rule}
        />
      </View>
      {hint ? <Text variant="small" color="dim">{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 44, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 14 },
  label: { flex: 1 },
});
