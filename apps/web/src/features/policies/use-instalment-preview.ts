"use client";

import { useEffect, useState } from "react";
import { errorMessage } from "@policydesk/shared/errors";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { type InstalmentPreview, previewInstalments } from "./instalments";

type Asked = Parameters<typeof previewInstalments>[1];
type Answer = { question: string; preview?: InstalmentPreview; error?: string };

/** What saving these facts would do to the payments. Asks a moment after the last change, and forgets answers that come too late. */
export function useInstalmentPreview(policy: Asked | null): { preview?: InstalmentPreview; error?: string; isLoading: boolean } {
  const question = policy && JSON.stringify(policy);
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    if (!question) return;
    let isCurrent = true;
    const timer = setTimeout(async () => {
      try {
        const preview = await previewInstalments(createBrowserSupabaseClient(), JSON.parse(question));
        if (isCurrent) setAnswer({ question, preview });
      } catch (reason) {
        if (isCurrent) setAnswer({ question, error: errorMessage(reason) });
      }
    }, 400);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [question]);

  if (!question) return { isLoading: false };
  // The last answer stays on screen until the next one is there, so that nothing jumps with every letter.
  return { preview: answer?.preview, error: answer?.error, isLoading: answer?.question !== question };
}
