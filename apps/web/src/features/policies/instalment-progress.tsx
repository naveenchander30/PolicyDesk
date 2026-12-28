"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { errorMessage } from "@policydesk/shared/errors";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { createSomeInstalments } from "./instalments";

/** Creates the payments that a page did not wait for, and counts them. Leaving the page loses nothing: the next one goes on. */
export function InstalmentProgress() {
  const router = useRouter();
  const [created, setCreated] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    async function run() {
      try {
        const supabase = createBrowserSupabaseClient();
        while (isCurrent) {
          const some = await createSomeInstalments(supabase);
          if (!isCurrent) return;
          // The page has old sums until it is loaded again. That also takes this notice away.
          if (some === 0) return router.refresh();
          setCreated((before) => before + some);
        }
      } catch (reason) {
        if (isCurrent) setError(errorMessage(reason));
      }
    }
    void run();
    return () => {
      isCurrent = false;
    };
  }, [attempt, router]);

  if (error) {
    return (
      <p className="notice is-late app-notice" role="alert">
        Not all new payments could be created, so some may be missing here. {error}{" "}
        <button className="quiet-button" onClick={() => { setError(null); setAttempt(attempt + 1); }}>Try again</button>
      </p>
    );
  }
  return (
    <p className="notice app-notice">
      {/* Read out once. The count changes too often for that. */}
      <span role="status">Creating the new payments of your policies. The sums here are not complete yet.</span>
      {created > 0 && ` ${created.toLocaleString("en-IN")} created so far.`}
    </p>
  );
}
