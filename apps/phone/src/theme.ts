import { useColorScheme } from "react-native";
import { DARK, LIGHT, type Colors } from "@policydesk/shared/tokens";

export type { Colors };

/** Every weight is a font of its own, because Android does not pick weights out of one family. */
export const FONTS = {
  medium: "HankenGrotesk-Medium",
  bold: "HankenGrotesk-Bold",
  heavy: "HankenGrotesk-ExtraBold",
  serif: "Newsreader-Italic",
};

/** The colours for the phone's light or dark setting. */
export function useColors(): Colors {
  return useColorScheme() === "dark" ? DARK : LIGHT;
}

/** Space between the content and the edge of the screen. */
export const EDGE = 20;

/** On a tablet or in a wide browser window the content stays as wide as on a large phone. */
export const COLUMN = { width: "100%", maxWidth: 640, alignSelf: "center" } as const;

/** Without the space that the phone keeps free at the bottom. */
export const TAB_BAR_HEIGHT = 55.5;
