import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { askServer } from "./ask-server";

const PATH = "/api/settings/notifications";
const STORED_AS = "policydesk-notifications";
/** Android's own settings show this name. The plugin in app.json uses the same id. */
const CHANNEL = { id: "news", name: "Messages and payments" };
const SIGN_OUT_LIMIT_MS = 4_000;

let openChat: string | null = null;

/** The chat on the screen. Nobody has to be told about a message there. */
export function setOpenChat(id: string | null) {
  openChat = id;
}

/** The page that a notification opens. */
export function pageOf(notification: Notifications.Notification): string {
  const url = notification.request.content.data?.url;
  return typeof url === "string" ? url : "";
}

if (Platform.OS === "android") {
  // While the app is open, Android leaves it to the app whether a notification is shown.
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const isNew = !openChat || pageOf(notification) !== `/messages/${openChat}`;
      return { shouldShowBanner: isNew, shouldShowList: isNew, shouldPlaySound: isNew, shouldSetBadge: false };
    },
  });
}

/** "blocked" is what the agent can change in Android's settings. "none" is an app, a phone or a server that has none. */
export type NotificationState = "on" | "blocked" | "none";

/**
 * Tells the server where this phone gets its notifications. It runs at every start, because Google can give the phone
 * another address, and Android asks the agent for permission only the first time.
 */
export async function startNotifications(): Promise<NotificationState> {
  if (Platform.OS !== "android") return "none";
  let address: string;
  try {
    // Fails in an app that was built without Firebase, so nobody is asked for a permission that leads to nothing.
    address = (await Notifications.getDevicePushTokenAsync()).data;
  } catch {
    return "none";
  }
  // Android shows its question only when there is a channel already.
  await Notifications.setNotificationChannelAsync(CHANNEL.id, { name: CHANNEL.name, importance: Notifications.AndroidImportance.HIGH });
  if (!(await Notifications.requestPermissionsAsync()).granted) return "blocked";
  try {
    await askServer(PATH, "POST", { kind: "android", endpoint: address });
    await AsyncStorage.setItem(STORED_AS, address);
    return "on";
  } catch {
    return "none";
  }
}

/** Whoever signs in next on this phone must not hear about the messages of the one before. Never fails. */
export async function stopNotifications(): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    const address = await AsyncStorage.getItem(STORED_AS);
    if (!address) return;
    const isOver = new Promise<void>((resolve) => setTimeout(resolve, SIGN_OUT_LIMIT_MS));
    await Promise.race([
      isOver,
      // The second makes the address useless, in case the server cannot be reached now.
      Promise.allSettled([askServer(PATH, "DELETE", { endpoint: address }, SIGN_OUT_LIMIT_MS), Notifications.unregisterForNotificationsAsync()]),
    ]);
    await Notifications.dismissAllNotificationsAsync();
    await AsyncStorage.removeItem(STORED_AS);
  } catch {
    // Signing out matters more.
  }
}
