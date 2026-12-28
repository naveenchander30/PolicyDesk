"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { errorMessage } from "@policydesk/shared/errors";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type Answer<Result> = { question: string; result?: Result; error?: string };

/**
 * What saving these facts of a policy would do, asked from the database by `ask`. Asks a moment after the last change,
 * and forgets answers that come too late. `ask` has to stay the same function.
 */
export function usePolicyPreview<Facts, Result>(
  facts: Facts | null,
  ask: (supabase: SupabaseClient, facts: Facts) => Promise<Result>
): { result?: Result; error?: string; isLoading: boolean } {
  const question = facts && JSON.stringify(facts);
  const [answer, setAnswer] = useState<Answer<Result> | null>(null);

  useEffect(() => {
    if (!question) return;
    let isCurrent = true;
    const timer = setTimeout(async () => {
      try {
        const result = await ask(createBrowserSupabaseClient(), JSON.parse(question));
        if (isCurrent) setAnswer({ question, result });
      } catch (reason) {
        if (isCurrent) setAnswer({ question, error: errorMessage(reason) });
      }
    }, 400);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [question, ask]);

  if (!question) return { isLoading: false };
  // The last answer stays on screen until the next one is there, so that nothing jumps with every letter.
  return { result: answer?.result, error: answer?.error, isLoading: answer?.question !== question };
}
