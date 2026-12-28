import { useState, type Ref } from "react";
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { FONTS, useColors } from "@/theme";
import { Text } from "./text";

type Props = Omit<TextInputProps, "style"> & {
  label: string;
  isRequired?: boolean;
  /** Below the field: how the input was understood. */
  hint?: string;
  /** Below the field: what is wrong with it. */
  error?: string;
  ref?: Ref<TextInput>;
};

export function TextField({ label, isRequired, hint, error, multiline, ...input }: Props) {
  const colors = useColors();
  const [hasFocus, setHasFocus] = useState(false);

  return (
    <View style={styles.field}>
      <Text variant="strong">{isRequired ? `${label} *` : label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error}
        placeholderTextColor={colors.dim}
        selectionColor={colors.late}
        cursorColor={colors.text}
        multiline={multiline}
        {...input}
        onFocus={(event) => {
          setHasFocus(true);
          input.onFocus?.(event);
        }}
        onBlur={(event) => {
          setHasFocus(false);
          input.onBlur?.(event);
        }}
        style={[
          styles.input,
          multiline && styles.multiline,
          { color: colors.text, borderColor: error ? colors.lateText : hasFocus ? colors.text : colors.dim },
          hasFocus && styles.focused,
        ]}
      />
      {error ? <Text variant="small" color="lateText">{error}</Text> : null}
      {hint ? <Text variant="small" color="dim">{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  input: {
    minHeight: 50,
    borderWidth: 1,
    // The thicker line of the field that is being typed in must not move the text.
    margin: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontFamily: FONTS.medium,
    fontSize: 17,
    // The box around it shows where the agent is typing, so the browser's own ring is not needed.
    outlineStyle: "solid",
    outlineWidth: 0,
  },
  focused: { borderWidth: 2, margin: 0 },
  multiline: { minHeight: 96, textAlignVertical: "top" },
});
