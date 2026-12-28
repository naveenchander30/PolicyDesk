import { useRef, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, View } from "react-native";

/**
 * Keeps its content above the keyboard on Android, where apps are drawn behind it. On iPhones the scroll views do that
 * themselves with `automaticallyAdjustKeyboardInsets`.
 */
export function KeyboardSpace({ children }: { children: ReactNode }) {
  const box = useRef<View>(null);
  const [top, setTop] = useState(0);

  return (
    <View ref={box} style={styles.fill} onLayout={() => box.current?.measureInWindow((_x, y) => setTop(y || 0))}>
      <KeyboardAvoidingView
        behavior="padding"
        enabled={Platform.OS === "android"}
        keyboardVerticalOffset={top}
        style={styles.fill}
      >
        {children}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
