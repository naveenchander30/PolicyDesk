import { StyleSheet, View } from "react-native";
import { Button, Text, useTheme } from "react-native-paper";

/** Says what went wrong, with a way to try again when there is one. */
export function Problem({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { colors, roundness } = useTheme();

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.box, { backgroundColor: colors.errorContainer, borderRadius: roundness }]}
    >
      <Text style={{ color: colors.onErrorContainer }}>{message}</Text>
      {onRetry ? (
        <Button mode="outlined" textColor={colors.onErrorContainer} onPress={onRetry} style={styles.retry}>
          Try again
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: 16, gap: 12 },
  retry: { alignSelf: "flex-start" },
});
