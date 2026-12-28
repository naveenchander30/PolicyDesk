import { PaperProvider } from "react-native-paper";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AuthGate } from "@/components/auth-gate";
import { policyDeskDarkTheme } from "@/theme";
import { Appearance, Platform, StyleSheet } from "react-native";

// The theme is always dark, so Android's own dialogs, such as the date picker, have
// to be dark on every phone too. On iPhones app.json takes care of it.
if (Platform.OS === "android") Appearance.setColorScheme("dark");

export default function App() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <PaperProvider theme={policyDeskDarkTheme}>
        <AuthGate />
        <StatusBar style="light" />
      </PaperProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
