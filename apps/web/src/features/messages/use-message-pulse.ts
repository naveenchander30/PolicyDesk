"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/toast-context";
import { askServer } from "@/lib/api";
import { fetchPulse } from "./message.queries";

const ON_MESSAGES_MS = 5_000;
const ELSEWHERE_MS = 60_000;
const FAILURES_BEFORE_NOTICE = 3;

/**
 * Asks every few seconds whether a conversation changed, and reloads the
 * Messages screen when one did. It pauses while nobody looks at the page.
 * Returns the number of conversations with unread messages.
 */
export function useMessagePulse(): number {
  const router = useRouter();
  const { addToast } = useToast();
  const isOnMessages = usePathname().startsWith("/messages");
  const [unread, setUnread] = useState(0);
  const lastVersion = useRef<string | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isStopped = false;
    let failures = 0;

    async function look() {
      try {
        const { version, unread } = await fetchPulse();
        if (isStopped) return;
        failures = 0;
        setUnread(unread);
        if (isOnMessages && version !== lastVersion.current) {
          // The first look only learns the version. The page itself is fresh.
          if (lastVersion.current !== null) router.refresh();
          // WhatsApp forgets files after 7 days. This saves them in time.
          askServer("/api/messages/files", "POST").catch(() => {});
        }
        lastVersion.current = version;
      } catch {
        if (isStopped) return;
        failures++;
        if (isOnMessages && failures === FAILURES_BEFORE_NOTICE) {
          addToast("New messages cannot be loaded right now. PolicyDesk keeps trying.", "error");
        }
      }
      if (!document.hidden) timer = setTimeout(look, isOnMessages ? ON_MESSAGES_MS : ELSEWHERE_MS);
    }

    function handleVisibility() {
      clearTimeout(timer);
      if (!document.hidden) look();
    }

    if (!document.hidden) look();
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      isStopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isOnMessages, router, addToast]);

  return unread;
}
