import { AccessibilityInfo, Platform } from "react-native";

let isOn = false;
// A browser cannot tell, and React Native for the web always says yes.
if (Platform.OS !== "web") {
  AccessibilityInfo.isScreenReaderEnabled().then((value) => (isOn = value), () => {});
  AccessibilityInfo.addEventListener("screenReaderChanged", (value) => (isOn = value));
}

/** Whether the phone reads the screen aloud (TalkBack or VoiceOver). */
export const isScreenReaderOn = () => isOn;
