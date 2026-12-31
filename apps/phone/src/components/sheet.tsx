import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { useInsets } from "@/lib/insets";
import { prefersReducedMotion } from "@/lib/motion";
import { COLUMN, EDGE, useColors } from "@/theme";
import { Text } from "./text";

type Props = { title: string; onClose: () => void; children: ReactNode };

/** A few things to choose from, at the bottom of the screen where the thumb is. */
export function Sheet({ title, onClose, children }: Props) {
  const colors = useColors();
  const { bottom } = useInsets();
  const rise = useRef(new Animated.Value(prefersReducedMotion() ? 0 : 1)).current;

  useEffect(() => {
    Animated.timing(rise, {
      toValue: 0,
      duration: 240,
      easing: Easing.bezier(0.23, 1, 0.32, 1),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [rise]);

  function leave() {
    if (prefersReducedMotion()) return onClose();
    Animated.timing(rise, {
      toValue: 1,
      duration: 160,
      easing: Easing.in(Easing.quad),
      useNativeDriver: Platform.OS !== "web",
    }).start(onClose);
  }

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={leave}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={leave} style={StyleSheet.absoluteFill}>
        <Animated.View style={[styles.shade, { opacity: Animated.subtract(1, rise) }]} />
      </Pressable>
      <Animated.View
        style={[
          styles.panel,
          { backgroundColor: colors.ground, borderTopColor: colors.text, paddingBottom: bottom + 12 },
          { transform: [{ translateY: Animated.multiply(rise, 420) }] },
        ]}
      >
        <View style={COLUMN}>
          <Text variant="heading" accessibilityRole="header" style={styles.title}>{title}</Text>
          {children}
        </View>
      </Animated.View>
    </Modal>
  );
}

export function SheetRow({ title, detail, onPress }: { title: string; detail: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={detail}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderTopColor: colors.rule }, pressed && { backgroundColor: colors.panel }]}
    >
      <Text variant="name">{title}</Text>
      <Text variant="quiet" color="dim">{detail}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shade: { flex: 1, backgroundColor: "rgba(19, 17, 20, 0.55)" },
  panel: { marginTop: "auto", borderTopWidth: 1.5 },
  title: { paddingHorizontal: EDGE, paddingTop: 20, paddingBottom: 14 },
  row: { minHeight: 64, justifyContent: "center", paddingHorizontal: EDGE, paddingVertical: 11, borderTopWidth: 1 },
});
