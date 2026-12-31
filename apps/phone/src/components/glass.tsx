import type { RefObject } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { BlurView } from "expo-blur";
import { useColors } from "@/theme";

/** Before Android 12 a phone cannot frost what lies below. The glass is then nearly solid, so that words stay readable. */
const CAN_FROST = Platform.OS !== "android" || Number(Platform.Version) >= 31;

type Props = {
  /** What lies below the glass. Android has to be told. */
  behind: RefObject<View | null>;
  /** A dark button, or a sheet over the whole screen. */
  kind: "button" | "sheet";
};

/** Frosted glass that fills what it is in. */
export function Glass({ behind, kind }: Props) {
  const colors = useColors();
  const tint = kind === "button" ? colors.stage : colors.ground;
  const strength = !CAN_FROST ? "f5" : kind === "button" ? "c4" : "a8";

  return (
    <View aria-hidden style={[StyleSheet.absoluteFill, styles.glass]}>
      <BlurView
        blurTarget={behind}
        blurMethod="dimezisBlurViewSdk31Plus"
        intensity={kind === "button" ? 45 : 60}
        tint="default"
        style={StyleSheet.absoluteFill}
      />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tint + strength }]} />
    </View>
  );
}

const styles = StyleSheet.create({ glass: { overflow: "hidden", pointerEvents: "none" } });
