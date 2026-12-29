import { useCallback, useEffect, useRef, useState } from "react";
import { dayInIndia } from "@policydesk/shared/dates";
import { createSomeInstalments } from "@/features/policies/instalments";
import { withinLimit } from "@/lib/within-limit";

/** "asking" until the database has answered for the first time: until then nobody knows whether payments are missing. */
type State = "asking" | "ready" | "creating" | "failed";

/**
 * Creates the payments that are due for it by now, once a day while the app is open. The page does not wait for that:
 * it is loaded again when payments were added. The database adds about 300 at a time, so it is asked until none is
 * left. `isLoading` belongs to the page, so that opening it, pulling it down and "Try again" all come here too.
 */
export function useNewInstalments({ isLoading, reload }: { isLoading: boolean; reload: () => Promise<void> }) {
  const [state, setState] = useState<State>("asking");
  const [created, setCreated] = useState(0);
  const isRunning = useRef(false);
  const doneOn = useRef("");
  const isGone = useRef(false);

  const create = useCallback(async () => {
    const today = dayInIndia();
    if (isRunning.current || doneOn.current === today) return;
    isRunning.current = true;
    let sum = 0;
    try {
      for (;;) {
        const some = await withinLimit(createSomeInstalments);
        if (isGone.current) return;
        // Any answer but a number of payments ends it too. Asking again without end would freeze the app.
        if (!(some > 0)) break;
        sum += some;
        setCreated(sum);
        setState("creating");
      }
      doneOn.current = today;
      setState("ready");
    } catch {
      if (isGone.current) return;
      setState("failed");
    } finally {
      isRunning.current = false;
    }
    if (sum > 0) await reload();
  }, [reload]);

  useEffect(() => {
    if (isLoading) create();
  }, [isLoading, create]);

  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  return { state, created, retry: create };
}
