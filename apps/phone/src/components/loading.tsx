import { useEffect, useRef } from "react";
import { Animated, Easing, Platform, StyleSheet, View } from "react-native";
import { prefersReducedMotion } from "@/lib/motion";
import { useColors } from "@/theme";
import { EMPTY, Rosette } from "./rosette";

const useNativeDriver = Platform.OS !== "web";

/** Runs from 0 to 1 again and again. With less movement it stays at 0. */
function useTurns(duration: number) {
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const loop = Animated.loop(Animated.timing(turn, { toValue: 1, duration, easing: Easing.linear, useNativeDriver }));
    loop.start();
    return () => loop.stop();
  }, [turn, duration]);
  return turn;
}

/** Nothing is known yet: an empty ring that turns. */
export function Loading() {
  const turn = useTurns(4000);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading" style={styles.ring}>
      <Animated.View
        style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}
      >
        <Rosette facts={EMPTY} typeName="Health" size={72} />
      </Animated.View>
    </View>
  );
}

/** Something is shown already and is being brought up to date. */
export function LoadingLine() {
  const colors = useColors();
  const turn = useTurns(1100);
  return (
    <View style={styles.track}>
      <Animated.View
        style={[
          styles.runner,
          { backgroundColor: colors.dim },
          { transform: [{ translateX: turn.interpolate({ inputRange: [0, 1], outputRange: [-120, 640] }) }] },
          prefersReducedMotion() && styles.still,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { alignSelf: "center", margin: 48 },
  track: { height: 2, overflow: "hidden" },
  runner: { width: 120, height: 2 },
  still: { width: "100%", transform: [] },
});
