import { View } from "react-native";
import { Path, Svg } from "react-native-svg";
import type { MessageStatus } from "@policydesk/shared/chat";
import { DARK, LIGHT } from "@policydesk/shared/tokens";
import { Text } from "@/components/text";
import { useColors } from "@/theme";

const TICK = "M1.5 6.5l3 3 6-7";
const DRAWINGS: Partial<Record<MessageStatus, string>> = {
  pending: "M8.5 1a5 5 0 1 1 0 10a5 5 0 1 1 0-10zM8.5 3.2V6l2 1.3",
  sent: TICK,
  delivered: `${TICK}M7.5 9.2l.3.3 6-7`,
  read: `${TICK}M7.5 9.2l.3.3 6-7`,
};

/** One tick for sent, two for delivered, two in blue for read, as in WhatsApp. Anything else is said in words. */
export function Ticks({ status, text }: { status: MessageStatus; text: string }) {
  const colors = useColors();
  const drawing = DRAWINGS[status];
  if (!drawing) return <Text variant="quiet" color="ground">· {text}</Text>;
  // The bubble turns the colours around, so its blue is the one of the other theme.
  const blue = (colors === DARK ? LIGHT : DARK).motor;
  return (
    <View accessible accessibilityLabel={text}>
      <Svg width={17} height={13} viewBox="0 0 16 12">
        <Path d={drawing} fill="none" stroke={status === "read" ? blue : colors.ground} strokeWidth={1.5} />
      </Svg>
    </View>
  );
}
