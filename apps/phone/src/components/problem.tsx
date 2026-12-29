import { StyleSheet, View } from "react-native";
import { useColors } from "@/theme";
import { Button } from "./button";
import { Text } from "./text";

type Props = { message: string; onRetry?: () => void; retryLabel?: string };

/** Says what went wrong, with a way to try again when there is one. */
export function Problem({ message, onRetry, retryLabel = "Try again" }: Props) {
  const colors = useColors();

  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.box, { borderColor: colors.late }]}>
      <Text variant="strong" color="lateText">{message}</Text>
      {onRetry ? <Button title={retryLabel} onPress={onRetry} isQuiet style={styles.retry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1.5, padding: 15, gap: 14 },
  retry: { alignSelf: "flex-start" },
});
