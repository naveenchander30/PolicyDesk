import { useRef } from "react";
import { ActivityIndicator, Animated, Platform, Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { prefersReducedMotion } from "@/lib/motion";
import { useColors } from "@/theme";
import { Text } from "./text";

type Props = {
  title: string;
  onPress: () => void;
  /** Outlined, for everything that is not the main thing to do. */
  isQuiet?: boolean;
  /** What it lies on, if not on the page: the dark band, the lime screen, or a bar in the colour of the text. */
  on?: "stage" | "paid" | "bar";
  /** Shows that it is working, and cannot be pressed meanwhile. */
  isBusy?: boolean;
  disabled?: boolean;
  /** Says more than the title, for people who cannot see what is next to the button. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, onPress, isQuiet, on, isBusy = false, disabled = isBusy, accessibilityLabel = title, style }: Props) {
  const colors = useColors();
  const scale = useRef(new Animated.Value(1)).current;

  const [fill, letters] = {
    page: ["text", "ground"] as const,
    stage: ["stageText", "stage"] as const,
    paid: ["onPaid", "paid"] as const,
    bar: ["ground", "text"] as const,
  }[on ?? "page"];

  function pressTo(toValue: number) {
    if (prefersReducedMotion()) return;
    Animated.timing(scale, { toValue, duration: 120, useNativeDriver: Platform.OS !== "web" }).start();
  }

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled, busy: isBusy }}
        disabled={disabled}
        onPress={onPress}
        onPressIn={() => pressTo(0.97)}
        onPressOut={() => pressTo(1)}
        style={({ pressed }) => [
          styles.button,
          { borderColor: colors[fill], backgroundColor: isQuiet ? undefined : colors[fill] },
          pressed && styles.pressed,
          disabled && !isBusy && styles.disabled,
        ]}
      >
        <Text variant="strong" color={isQuiet ? fill : letters} style={isBusy && styles.hidden}>
          {title}
        </Text>
        {isBusy ? (
          <ActivityIndicator size="small" color={colors[isQuiet ? fill : letters]} style={StyleSheet.absoluteFill} />
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    borderWidth: 1.5,
    paddingHorizontal: 15,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.45 },
  // The title keeps its room, so that nothing moves while the button is working.
  hidden: { opacity: 0 },
});
