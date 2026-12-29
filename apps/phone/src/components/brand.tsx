import { StyleSheet, View } from "react-native";
import { useColors } from "@/theme";
import { LogoMark } from "./rosette";
import { Text } from "./text";

/** The mark and the name, for the dark band at the top. */
export function Brand() {
  const { stageText } = useColors();
  return (
    <View style={styles.row}>
      <LogoMark size={30} color={stageText} />
      <Text variant="subheading" color="stageText">PolicyDesk</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 5 },
});
