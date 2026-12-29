import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { initialWindowMetrics, SafeAreaProvider } from "react-native-safe-area-context";
import { ServerGate } from "@/components/server-gate";
import { FONTS, useColors } from "@/theme";
import medium from "./assets/fonts/HankenGrotesk-Medium.ttf";
import bold from "./assets/fonts/HankenGrotesk-Bold.ttf";
import heavy from "./assets/fonts/HankenGrotesk-ExtraBold.ttf";
import serif from "./assets/fonts/Newsreader-Italic.ttf";

export default function App() {
  const colors = useColors();
  const [hasFonts, fontProblem] = useFonts({
    [FONTS.medium]: medium,
    [FONTS.bold]: bold,
    [FONTS.heavy]: heavy,
    [FONTS.serif]: serif,
  });

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <View style={[styles.root, { backgroundColor: colors.ground }]}>
          {/* Without its fonts the app is less pretty, but works. */}
          {hasFonts || fontProblem ? <ServerGate /> : null}
        </View>
        <StatusBar style="auto" />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
