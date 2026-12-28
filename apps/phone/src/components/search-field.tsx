import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { COLUMN, EDGE, FONTS, useColors } from "@/theme";
import { Icon } from "./icon";

type Props = { label: string; placeholder: string; value: string; onChange: (text: string) => void };

export function SearchField({ label, placeholder, value, onChange }: Props) {
  const colors = useColors();
  const [hasFocus, setHasFocus] = useState(false);

  return (
    <View style={styles.space}>
      <View style={[styles.box, { borderColor: hasFocus ? colors.text : colors.dim }, hasFocus && styles.focused]}>
        <TextInput
          accessibilityLabel={label}
          placeholder={placeholder}
          placeholderTextColor={colors.dim}
          selectionColor={colors.late}
          cursorColor={colors.text}
          value={value}
          onChangeText={onChange}
          onFocus={() => setHasFocus(true)}
          onBlur={() => setHasFocus(false)}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={[styles.input, { color: colors.text }]}
        />
        {value ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => onChange("")} style={styles.clear}>
            <Icon name="close" size={18} color={colors.text} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  space: { ...COLUMN, paddingHorizontal: EDGE, paddingVertical: 14 },
  box: { flexDirection: "row", alignItems: "center", minHeight: 48, borderWidth: 1, margin: 1 },
  focused: { borderWidth: 2, margin: 0 },
  input: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 13,
    paddingVertical: 8,
    fontFamily: FONTS.medium,
    fontSize: 17,
    // The box around it shows where the agent is typing, so the browser's own ring is not needed.
    outlineStyle: "solid",
    outlineWidth: 0,
  },
  clear: { width: 46, minHeight: 46, alignItems: "center", justifyContent: "center" },
});
