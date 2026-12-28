import { useEffect, useState } from "react";
import { errorMessage } from "@policydesk/shared/errors";
import { supabase } from "@/lib/supabase";
import { withinLimit } from "@/lib/within-limit";
import type { PolicyInput } from "./policy.types";

type Instalment = { due_date: string; amount_due: number };

/** What saving a policy would do to its payments. */
export type InstalmentPreview = {
  added: Instalment[];
  /** As they are now. */
  removed: Instalment[];
  /** With their new amount. */
  changed: Instalment[];
  /** Payments that the agent made and that count as an instalment, so that none is added for them. */
  counted: Instalment[];
  /** The first instalment after those. PolicyDesk creates it 60 days before. Null when there is none. */
  next_day: string | null;
};

/** Creates what is due by now. Calling it again, or twice at once, adds nothing. */
export async function ensureInstalments(signal: AbortSignal): Promise<void> {
  const { error } = await supabase.rpc("ensure_instalments").abortSignal(signal);
  if (error) throw error;
}

type Answer = { question: string; preview?: InstalmentPreview; error?: string };

/**
 * What saving this policy would do to its payments. The database tries the change and takes it back. It is asked a
 * moment after the last change. Null asks nothing.
 */
export function useInstalmentPreview(policy: (Partial<PolicyInput> & { id?: string }) | null) {
  const question = policy && JSON.stringify(policy);
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    if (!question) return;
    const run = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const preview = await withinLimit(async (signal) => {
          const { data, error } = await supabase
            .rpc("preview_instalments", { p_policy: JSON.parse(question) })
            .abortSignal(signal);
          if (error) throw error;
          return data as InstalmentPreview;
        }, run);
        if (!run.signal.aborted) setAnswer({ question, preview });
      } catch (error) {
        if (!run.signal.aborted) setAnswer({ question, error: errorMessage(error) });
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      run.abort();
    };
  }, [question]);

  // An answer to an earlier question could be wrong by now, so it is not shown.
  return answer?.question === question ? answer : null;
}
