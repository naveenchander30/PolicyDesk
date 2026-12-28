import { StyleSheet, View } from "react-native";
import { useColors } from "@/theme";
import { Button } from "./button";
import { Text } from "./text";

/** Says what went wrong, with a way to try again when there is one. */
export function Problem({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const colors = useColors();

  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.box, { borderColor: colors.late }]}>
      <Text variant="strong" color="lateText">{message}</Text>
      {onRetry ? <Button title="Try again" onPress={onRetry} isQuiet style={styles.retry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1.5, padding: 15, gap: 14 },
  retry: { alignSelf: "flex-start" },
});
