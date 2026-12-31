import { useState } from "react";
import type { MaterialTopTabBarProps } from "@react-navigation/material-top-tabs";
import { Animated, type LayoutRectangle, Pressable, StyleSheet, View } from "react-native";
import { Brand } from "@/components/brand";
import { Icon } from "@/components/icon";
import { Text } from "@/components/text";
import { useUnread } from "@/features/messages/use-pulse";
import { useInsets } from "@/lib/insets";
import { COLUMN, EDGE, useColors } from "@/theme";
import { useAppNavigation } from "./routes";

/** The dark bar at the top: the name, the messages, and the four parts of the app. */
export function TopBar({ state, navigation, descriptors, position }: MaterialTopTabBarProps) {
  const colors = useColors();
  const { top } = useInsets();
  const app = useAppNavigation<"Home">();
  const unread = useUnread();
  const [places, setPlaces] = useState<Record<number, LayoutRectangle>>({});
  const all = state.routes.map((_, i) => places[i]);

  return (
    <View style={{ backgroundColor: colors.stage, paddingTop: top + 6 }}>
      <View style={styles.row}>
        <Brand />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={unread > 0 ? `Messages, ${unread} unread` : "Messages"}
          onPress={() => app.navigate("MessageList")}
          style={({ pressed }) => [styles.icon, pressed && styles.pressed]}
        >
          <Icon name="messages" size={26} color={colors.stageText} />
          {unread > 0 ? (
            <View style={[styles.count, { backgroundColor: colors.stageLate, borderColor: colors.stage }]}>
              <Text variant="small" color="onPaid" allowFontScaling={false} style={styles.number}>{unread > 99 ? "99" : unread}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      <View accessibilityRole="tablist" style={styles.tabs}>
        {state.routes.map((route, i) => {
          const isOpen = i === state.index;

          function open() {
            const { defaultPrevented } = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!isOpen && !defaultPrevented) navigation.navigate(route.name, route.params);
          }

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: isOpen }}
              onPress={open}
              onLayout={({ nativeEvent: { layout } }) => setPlaces((known) => ({ ...known, [i]: layout }))}
              style={styles.tab}
            >
              <Text variant="strong" color={isOpen ? "stageText" : "stageDim"} maxFontSizeMultiplier={1.25} numberOfLines={1}>
                {descriptors[route.key].options.title}
              </Text>
            </Pressable>
          );
        })}
        {all.every(Boolean) ? <Line places={all} position={position} color={colors.stageText} /> : null}
      </View>
    </View>
  );
}

/** Below the open tab. It follows the finger from one to the next. */
function Line({ places, position, color }: { places: LayoutRectangle[]; position: MaterialTopTabBarProps["position"]; color: string }) {
  const inputRange = places.map((_, i) => i);
  // It is one point wide and drawn larger, because only that can follow the finger without a delay.
  const x = position.interpolate({ inputRange, outputRange: places.map(({ x, width }) => x + width / 2) });
  const width = position.interpolate({ inputRange, outputRange: places.map(({ width }) => width) });
  return <Animated.View style={[styles.line, { backgroundColor: color, transform: [{ translateX: x }, { scaleX: width }] }]} />;
}

const styles = StyleSheet.create({
  row: { ...COLUMN, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: EDGE, paddingRight: EDGE - 10 },
  icon: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.6 },
  count: { position: "absolute", top: 4, right: 2, minWidth: 20, height: 20, paddingHorizontal: 3, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  number: { fontSize: 11.5, lineHeight: 15, fontVariant: ["tabular-nums"] },
  // As wide as their words, with the first one in line with everything below it.
  tabs: { ...COLUMN, flexDirection: "row", justifyContent: "space-between", paddingHorizontal: EDGE },
  tab: { minHeight: 46, justifyContent: "center" },
  line: { position: "absolute", left: -0.5, bottom: 0, width: 1, height: 4 },
});
