import { memo, useEffect, useMemo, useRef } from "react";
import { Animated, Easing, Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { Path, Svg } from "react-native-svg";
import { formatRupees } from "@policydesk/shared/money";
import { olderThan, ribbon } from "@policydesk/shared/ribbon";
import { Text } from "@/components/text";
import { prefersReducedMotion } from "@/lib/motion";
import { EDGE, useColors } from "@/theme";
import type { Today } from "./today.queries";

const HEIGHT = 118;
const LABEL_WIDTH = 90;

// Stays set while the app is open, so the ribbon draws itself once and not on every visit.
let hasDrawn = false;

type Props = Today["ribbon"] & { today: string };

/** Money by day. Each day's width is what is due on it. */
export const RibbonChart = memo(function RibbonChart({ days, range, words, today }: Props) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const drawing = useMemo(() => ribbon(days, range, today), [days, range, today]);
  const older = olderThan(days, range, today);
  const cover = useRef(new Animated.Value(hasDrawn || prefersReducedMotion() ? 1 : 0)).current;

  useEffect(() => {
    hasDrawn = true;
    Animated.timing(cover, {
      toValue: 1,
      duration: 900,
      easing: Easing.bezier(0.23, 1, 0.32, 1),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [cover]);

  const label = (at: number, text: string, color: "stageText" | "stageDim" | "stageLate") => (
    <Text
      key={text}
      variant="quiet"
      color={color}
      maxFontSizeMultiplier={1.3}
      numberOfLines={1}
      style={[styles.label, { left: Math.min(Math.max(at * width - LABEL_WIDTH / 2, 0), width - LABEL_WIDTH) }]}
    >
      {text}
    </Text>
  );

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={words}>
      {older > 0 ? (
        <Text variant="quiet" color="stageLate" maxFontSizeMultiplier={1.3} style={styles.older}>
          {formatRupees(older)} older
        </Text>
      ) : null}
      <View style={styles.band}>
        <Svg width={width} height={HEIGHT} viewBox={`0 0 ${drawing.width} ${drawing.height}`} preserveAspectRatio="none">
          <Path
            d={drawing.late}
            fill="none"
            stroke={drawing.hasLate ? colors.stageLate : colors.stageDim}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          <Path d={drawing.upcoming} fill="none" stroke={colors.stageText} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        </Svg>
        {/* The band draws itself from left to right: a cover in the colour behind it moves out of the way. */}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: colors.stage },
            { transform: [{ translateX: Animated.multiply(cover, width) }] },
          ]}
        />
        <View style={[styles.today, { left: drawing.today * width, backgroundColor: colors.stageText }]} />
      </View>
      <View style={styles.labels}>
        {label(drawing.today, "today", "stageText")}
        {drawing.labels
          .filter(({ needsRoom }) => !needsRoom)
          .map(({ at, text, isLate }) => label(at, text, isLate ? "stageLate" : "stageDim"))}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  older: { paddingHorizontal: EDGE, marginBottom: -14 },
  band: { height: HEIGHT, overflow: "hidden" },
  today: { position: "absolute", top: 0, bottom: 0, width: 1.5 },
  labels: { height: 34 },
  label: { position: "absolute", top: 4, width: LABEL_WIDTH, textAlign: "center", fontSize: 15.5 },
});
