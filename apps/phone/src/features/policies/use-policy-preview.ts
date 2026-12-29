import { useEffect, useState } from "react";
import { errorMessage } from "@policydesk/shared/errors";
import { withinLimit } from "@/lib/within-limit";
import type { PolicyInput } from "./policy.types";

type Facts = Partial<PolicyInput> & { id?: string };
type Answer<Result> = { question: string; result?: Result; error?: string };

/**
 * What saving these facts of a policy would do, asked from the database by `ask` a moment after the last change. Null
 * asks nothing. `ask` has to stay the same function.
 */
export function usePolicyPreview<Result>(
  facts: Facts | null,
  ask: (facts: Facts, signal: AbortSignal) => Promise<Result>,
) {
  const question = facts && JSON.stringify(facts);
  const [answer, setAnswer] = useState<Answer<Result> | null>(null);

  useEffect(() => {
    if (!question) return;
    const run = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await withinLimit((signal) => ask(JSON.parse(question), signal), run);
        if (!run.signal.aborted) setAnswer({ question, result });
      } catch (error) {
        if (!run.signal.aborted) setAnswer({ question, error: errorMessage(error) });
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      run.abort();
    };
  }, [question, ask]);

  // An answer to an earlier question could be wrong by now, so it is not shown.
  return answer?.question === question ? answer : null;
}
