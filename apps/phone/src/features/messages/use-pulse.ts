import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { fetchPulse, saveFiles } from "./message.queries";

const ON_MESSAGES_MS = 5_000;
const ELSEWHERE_MS = 60_000;

// The number belongs to the whole app: the tabs show it, and every look at the messages brings it up to date.
let unread = 0;
const listeners = new Set<() => void>();

function setUnread(count: number) {
  if (count === unread) return;
  unread = count;
  listeners.forEach((tell) => tell());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Calls `look` again and again while the app is open. The next time counts from when the answer came. */
function repeat(look: () => Promise<void>, pause: number): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isOver = false;
  const run = async () => {
    clearTimeout(timer);
    // Without a connection there is nothing to tell. The next look may have one.
    await look().catch(() => {});
    clearTimeout(timer);
    if (!isOver && AppState.currentState !== "background") timer = setTimeout(run, pause);
  };
  run();
  const appState = AppState.addEventListener("change", (state) => {
    if (state === "active") run();
  });
  return () => {
    isOver = true;
    clearTimeout(timer);
    appState.remove();
  };
}

/** In how many conversations something is unread, asked once a minute. */
export function useUnread(): number {
  useEffect(() => repeat(async () => setUnread((await fetchPulse(null)).unread), ELSEWHERE_MS), []);
  return useSyncExternalStore(subscribe, () => unread);
}

/** Calls `onChange` when something happened in the list, or in one conversation, while its screen is open. */
export function usePulse(conversationId: string | null, onChange: () => void) {
  const last = useRef<string | null>(null);
  useFocusEffect(
    useCallback(
      () =>
        repeat(async () => {
          const pulse = await fetchPulse(conversationId);
          setUnread(pulse.unread);
          const now = conversationId ? `${pulse.chat}` : pulse.version;
          // The first look only learns where things stand. The screen itself is fresh.
          if (now !== last.current) saveFiles();
          if (last.current !== null && now !== last.current) onChange();
          last.current = now;
        }, ON_MESSAGES_MS),
      [conversationId, onChange],
    ),
  );
}
