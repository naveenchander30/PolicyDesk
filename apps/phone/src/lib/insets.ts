import { useContext } from "react";
import { SafeAreaInsetsContext, type EdgeInsets } from "react-native-safe-area-context";

const NONE: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** The parts of the screen that the phone uses itself, such as the status bar. */
export const useInsets = () => useContext(SafeAreaInsetsContext) ?? NONE;
