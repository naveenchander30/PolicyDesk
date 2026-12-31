import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";
import type { NavigationContainerRef } from "@react-navigation/native";
import * as Notifications from "expo-notifications";
import { type NotificationState, pageOf, startNotifications } from "@/lib/notifications";
import type { Tabs } from "@/navigation/routes";

let state: NotificationState = "none";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

async function start() {
  state = await startNotifications().catch(() => "none" as const);
  listeners.forEach((tell) => tell());
}

export const useNotificationState = () => useSyncExternalStore(subscribe, () => state);

/** Turns notifications on for whoever is signed in, and opens what they are about. Returns what to call once screens can be opened. */
export function useNotifications(navigation: NavigationContainerRef<Tabs>) {
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    start();
    // The agent may come back from Android's settings.
    const appState = AppState.addEventListener("change", (now) => {
      if (now === "active" && state === "blocked") start();
    });
    return () => appState.remove();
  }, []);

  useEffect(() => {
    if (!isReady || Platform.OS !== "android") return;
    function open(response: Notifications.NotificationResponse | null) {
      if (!response) return;
      // Otherwise the next sign-in would open it again.
      Notifications.clearLastNotificationResponse();
      const page = pageOf(response.notification);
      const id = /^\/messages\/([0-9a-f-]{36})$/.exec(page)?.[1];
      if (id) navigation.navigate("Messages", { screen: "Chat", params: { id }, initial: false });
      else if (page === "/today") navigation.navigate("Today", { screen: "TodayHome" });
    }
    // The one that has started the app came before anybody listened.
    open(Notifications.getLastNotificationResponse());
    const responses = Notifications.addNotificationResponseReceivedListener(open);
    return () => responses.remove();
  }, [isReady, navigation]);

  return useCallback(() => setIsReady(true), []);
}
