import { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet } from "react-native";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Text } from "@/components/text";
import { prefersReducedMotion } from "@/lib/motion";
import { isScreenReaderOn } from "@/lib/screen-reader";
import { COLUMN, useColors } from "@/theme";

const SHOWN_FOR_MS = 8000;

type Props = {
  text: string;
  undo?: () => void;
  retry?: () => void;
  /** Waits while something covers it, so that Undo can be used for the full time afterwards. */
  isCovered: boolean;
  onClose: () => void;
  /** What the phone keeps free below it. */
  bottom: number;
};

/** Says how it went, at the bottom of the screen, with Undo when there is something to undo. */
export function NoticeBar({ text, undo, retry, isCovered, onClose, bottom }: Props) {
  const colors = useColors();
  const rise = useRef(new Animated.Value(prefersReducedMotion() ? 0 : 1)).current;

  useEffect(() => {
    Animated.timing(rise, {
      toValue: 0,
      duration: 240,
      easing: Easing.bezier(0.23, 1, 0.32, 1),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [rise]);

  useEffect(() => {
    if (isCovered) return;
    // Android reads the live region below. iPhones have to be told.
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(text);
    // Finding the button by listening takes longer than any fixed time.
    if (isScreenReaderOn()) return;
    const timer = setTimeout(onClose, SHOWN_FOR_MS);
    return () => clearTimeout(timer);
  }, [text, isCovered, onClose]);

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[
        styles.bar,
        { backgroundColor: colors.text, bottom, opacity: Animated.subtract(1, rise), transform: [{ translateY: Animated.multiply(rise, 40) }] },
      ]}
    >
      <Text variant="strong" color="ground" style={styles.text}>{text}</Text>
      {undo ? <Button title="Undo" onPress={undo} on="bar" /> : null}
      {retry ? <Button title="Try again" onPress={retry} on="bar" /> : null}
      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.close}>
        <Icon name="close" size={18} color={colors.ground} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    ...COLUMN,
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 64,
    paddingLeft: 20,
    paddingRight: 4,
    paddingVertical: 10,
  },
  text: { flex: 1, paddingRight: 6 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
