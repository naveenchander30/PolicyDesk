import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { useInsets } from "@/lib/insets";
import { TAB_BAR_HEIGHT } from "@/theme";
import { reloadOpenScreens } from "./load";
import { NoticeBar } from "./notice-bar";

export type Notice = {
  text: string;
  undo?: () => void;
  retry?: () => void;
  /** Covers the whole screen first, until it calls `onDone`. */
  cover?: (onDone: () => void) => ReactNode;
};

type Notices = {
  show: (notice: Notice | null) => void;
  /** What is being saved now. One change at a time, wherever the agent goes meanwhile. */
  savingId: string | null;
  /** `change` saves something and returns what to say about it. Whatever is on the screen by then is read again. */
  save: (id: string, change: () => Promise<Notice>) => Promise<void>;
};

const Context = createContext<Notices | null>(null);

/**
 * Says how something went. It belongs to the whole app and not to a screen, because the agent may have left that screen
 * before the answer arrives.
 */
export function NoticeProvider({ children }: { children: ReactNode }) {
  const [savingId, setSavingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const { bottom } = useInsets();

  const save = useCallback(async (id: string, change: () => Promise<Notice>) => {
    setSavingId(id);
    setNotice(null);
    setNotice(await change());
    await reloadOpenScreens();
    setSavingId(null);
  }, []);
  // Only the notice that is meant. The time of an earlier one can end just when the next one has come.
  const close = useCallback(() => setNotice((shown) => (shown === notice ? null : shown)), [notice]);
  const uncover = useCallback(() => setNotice((shown) => shown && { ...shown, cover: undefined }), []);
  const value = useMemo(() => ({ show: setNotice, savingId, save }), [savingId, save]);

  return (
    <Context.Provider value={value}>
      {children}
      {notice ? (
        <NoticeBar
          text={notice.text}
          undo={notice.undo}
          retry={notice.retry}
          isCovered={Boolean(notice.cover)}
          onClose={close}
          bottom={TAB_BAR_HEIGHT + bottom}
        />
      ) : null}
      {notice?.cover?.(uncover)}
    </Context.Provider>
  );
}

export function useNotices(): Notices {
  const notices = useContext(Context);
  if (!notices) throw new Error("useNotices() needs a NoticeProvider above it.");
  return notices;
}
