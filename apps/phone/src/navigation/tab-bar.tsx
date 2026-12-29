import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { useInsets } from "@/lib/insets";
import { TAB_BAR_HEIGHT, useColors } from "@/theme";

/** The tabs are words, and share the width equally: a fifth one still fits on a small phone. */
export function TabBar({ state, navigation }: BottomTabBarProps) {
  const colors = useColors();
  const { bottom } = useInsets();

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { backgroundColor: colors.ground, borderTopColor: colors.text, paddingBottom: bottom }]}
    >
      {state.routes.map((route, i) => {
        const isOpen = i === state.index;

        function open() {
          // A stack listens for this event and returns to its first screen when its open tab is pressed.
          const { defaultPrevented } = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!isOpen && !defaultPrevented) navigation.navigate(route.name, route.params);
        }

        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: isOpen }}
            onPress={open}
            style={[styles.tab, { borderTopColor: isOpen ? colors.text : "transparent" }]}
          >
            <Text
              variant="strong"
              color={isOpen ? "text" : "dim"}
              maxFontSizeMultiplier={1.25}
              numberOfLines={1}
              style={styles.name}
            >
              {route.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", borderTopWidth: 1.5 },
  tab: { flex: 1, height: TAB_BAR_HEIGHT - 1.5, alignItems: "center", justifyContent: "center", borderTopWidth: 4, paddingBottom: 4 },
  name: { fontSize: 14.5, lineHeight: 20 },
});
