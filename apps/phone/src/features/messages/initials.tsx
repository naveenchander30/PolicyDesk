import { StyleSheet, View } from "react-native";
import { initialsOf } from "@policydesk/shared/chat";
import { Text } from "@/components/text";
import { useColors } from "@/theme";

/** In the place of a picture. WhatsApp gives a business the name and the number of a client, but never the picture. */
export function Initials({ name, size = 46 }: { name: string; size?: number }) {
  const colors = useColors();
  return (
    <View aria-hidden style={[styles.box, { width: size, height: size, borderColor: colors.dim, backgroundColor: colors.panel }]}>
      <Text variant="strong" allowFontScaling={false} style={{ fontSize: size * 0.36, lineHeight: size * 0.5 }}>{initialsOf(name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ box: { alignItems: "center", justifyContent: "center", borderWidth: 1 } });
