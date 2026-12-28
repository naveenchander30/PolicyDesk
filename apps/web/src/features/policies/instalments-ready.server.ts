import { cache } from "react";
import { dayInIndia } from "@policydesk/shared/dates";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ensureInstalments } from "./instalments";

// Once a day for each agent is enough, because saving a policy creates its payments at once.
const doneOn = new Map<string, string>();

/**
 * Creates the payments that became due for creation. Everything that reads payments waits for this first, or an
 * agent who opens PolicyDesk in the morning would miss the new ones. False when it failed: the page still works then,
 * and says that payments may be missing.
 */
export const instalmentsReady = cache(async (): Promise<boolean> => {
  // Outside the try: while building, Next.js throws here to learn that the page depends on who asks.
  const supabase = await createServerSupabaseClient();
  try {
    const { data } = await supabase.auth.getClaims();
    const agentId = data?.claims.sub;
    const today = dayInIndia();
    if (!agentId || doneOn.get(agentId) === today) return true;

    await ensureInstalments(supabase);
    doneOn.set(agentId, today);
    return true;
  } catch (error) {
    console.error("New instalments could not be created:", error);
    return false;
  }
});
