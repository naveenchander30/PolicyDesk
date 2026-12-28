import { errorMessage } from "@policydesk/shared/errors";
import { instalmentsReady } from "@/features/policies/instalments-ready.server";
import type { LeftOutClient, Reminder } from "@/lib/reminders/reminder-rules";
import { fetchReminderPlan } from "@/lib/reminders/send-reminders";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchConnection } from "@/lib/whatsapp/connection";

export type LoadedPlan = {
  due: Omit<Reminder, "payments">[];
  /** Clients who would get one, if it was recorded that they agreed to messages. */
  needPermission: LeftOutClient[];
  /** Clients who are due one, but cannot be messaged for another reason. */
  others: LeftOutClient[];
  isConnected: boolean;
  /** What is wrong with the connected number. */
  problem: string | null;
  /** Why the lists could not be loaded. */
  loadError?: string;
};

/** Never fails, so that the rest of a page stays usable. The reason is in the answer instead. */
export async function loadReminderPlan(): Promise<LoadedPlan> {
  try {
    await instalmentsReady();
    const supabase = await createServerSupabaseClient();
    const [{ due, leftOut }, connection] = await Promise.all([fetchReminderPlan(supabase), fetchConnection(supabase)]);
    return {
      due: due.map(({ clientId, clientName, phone, text, mentions }) => ({ clientId, clientName, phone, text, mentions })),
      needPermission: leftOut.filter((client) => client.needsPermission),
      others: leftOut.filter((client) => !client.needsPermission),
      isConnected: connection !== null,
      problem: connection?.problem ?? null
    };
  } catch (error) {
    return { due: [], needPermission: [], others: [], isConnected: false, problem: null, loadError: errorMessage(error) };
  }
}
