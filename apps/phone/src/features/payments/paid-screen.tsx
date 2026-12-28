import { useCallback, useEffect, useRef } from "react";
import { Animated, Easing, Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import type { PolicyFacts } from "@policydesk/shared/rosette";
import { rosetteInWords } from "@policydesk/shared/rosette";
import { Button } from "@/components/button";
import { Rosette } from "@/components/rosette";
import { Text } from "@/components/text";
import { useInsets } from "@/lib/insets";
import { prefersReducedMotion } from "@/lib/motion";
import { isScreenReaderOn } from "@/lib/screen-reader";
import { EDGE, FONTS, useColors } from "@/theme";

// Long enough for the drawing and one look at it.
const SHOWN_FOR_MS = 2600;

export type PaidMoment = { what: string; facts: PolicyFacts; typeName: string };

type Props = PaidMoment & { onUndo: () => void; onDone: () => void };

/**
 * The one loud moment: a premium is paid and its ring closes. It comes after the payment is saved, leaves by itself, and
 * a touch anywhere sends it away at once.
 */
export function PaidScreen({ what, facts, typeName, onUndo, onDone }: Props) {
  const colors = useColors();
  const insets = useInsets();
  const { width, height } = useWindowDimensions();
  const slide = useRef(new Animated.Value(0)).current;
  // On a small phone with large letters the words come first.
  const size = Math.min(width - 2 * EDGE, height * 0.4, 340);

  const leave = useCallback(() => {
    if (prefersReducedMotion()) return onDone();
    Animated.timing(slide, {
      toValue: 1,
      duration: 260,
      easing: Easing.bezier(0.32, 0.72, 0, 1),
      useNativeDriver: Platform.OS !== "web",
    }).start(onDone);
  }, [slide, onDone]);

  useEffect(() => {
    if (isScreenReaderOn()) return;
    const timer = setTimeout(leave, SHOWN_FOR_MS);
    return () => clearTimeout(timer);
  }, [leave]);

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onDone}>
      <StatusBar style="dark" />
      <Animated.View
        style={[
          styles.screen,
          { backgroundColor: colors.paid, paddingTop: insets.top + 28, paddingBottom: insets.bottom + EDGE },
          { transform: [{ translateY: Animated.multiply(slide, height) }] },
        ]}
      >
        <Pressable accessible={false} onPress={leave} style={styles.rest}>
          <View accessible accessibilityRole="alert" accessibilityLiveRegion="polite">
            <Text
              color="onPaid"
              allowFontScaling={false}
              style={[styles.paid, { fontSize: Math.min(width * 0.28, 140), lineHeight: Math.min(width * 0.28, 140) }]}
            >
              Paid.
            </Text>
            <Text variant="heading" color="onPaid" maxFontSizeMultiplier={1.4}>{what}</Text>
            <Text variant="quiet" color="onPaid" maxFontSizeMultiplier={1.4} style={styles.years}>
              {rosetteInWords(facts, null).years}
            </Text>
          </View>
          <View style={styles.drawing}>
            <Rosette facts={facts} typeName={typeName} size={size} ink={colors.onPaid} draws />
          </View>
        </Pressable>
        <View style={styles.buttons}>
          <Button title="Undo" onPress={onUndo} on="paid" isQuiet style={styles.button} />
          <Button title="Done" onPress={leave} on="paid" style={styles.button} />
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: EDGE },
  rest: { flex: 1 },
  paid: { fontFamily: FONTS.heavy, letterSpacing: -5 },
  years: { fontSize: 21, lineHeight: 28 },
  drawing: { flex: 1, minHeight: 0, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  buttons: { flexDirection: "row", gap: 12 },
  button: { flex: 1 },
});
