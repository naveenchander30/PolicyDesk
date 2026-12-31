import { View } from "react-native";
import { Path, Svg } from "react-native-svg";

const PATHS = {
  down: "M5 9l7 7 7-7",
  add: "M12 4v16M4 12h16",
  messages: "M3.5 4h17v12.5H11L6 21v-4.5H3.5zM7.5 8.5h9M7.5 12h6",
  send: "M3 4l18 8-18 8 3.5-8zM6.5 12H21",
  close: "M5 5l14 14M19 5L5 19",
  calendar: "M4 6h16v14H4zM4 10.5h16M8.5 3v5M15.5 3v5",
};

export function Icon({ name, color, size = 22 }: { name: keyof typeof PATHS; color: string; size?: number }) {
  return (
    <View aria-hidden>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d={PATHS[name]} fill="none" stroke={color} strokeWidth={1.6} />
      </Svg>
    </View>
  );
}
