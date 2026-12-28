import { cache } from "react";
import { dayInIndia } from "@policydesk/shared/dates";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createSomeInstalments } from "./instalments";

// Once a day for each agent is enough, because saving a policy creates its payments at once.
const doneOn = new Map<string, string>();

/** After this time the page is shown, and the rest is created from there, where the agent sees that something happens. */
const LONGEST_WAIT_MS = 1500;

export type InstalmentsState = "ready" | "unfinished" | "failed";

/**
 * Creates the payments that became due for creation. Everything that reads payments waits for this first, or an
 * agent who opens PolicyDesk in the morning would miss the new ones. When it fails or takes long, the page still works
 * and says that payments may be missing.
 */
export const instalmentsReady = cache(async (): Promise<InstalmentsState> => {
  // Outside the try: while building, Next.js throws here to learn that the page depends on who asks.
  const supabase = await createServerSupabaseClient();
  try {
    const { data } = await supabase.auth.getClaims();
    const agentId = data?.claims.sub;
    const today = dayInIndia();
    if (!agentId || doneOn.get(agentId) === today) return "ready";

    const start = Date.now();
    while ((await createSomeInstalments(supabase)) > 0) {
      if (Date.now() - start > LONGEST_WAIT_MS) return "unfinished";
    }
    doneOn.set(agentId, today);
    return "ready";
  } catch (error) {
    console.error("New instalments could not be created:", error);
    return "failed";
  }
});
