import { errorMessage } from "@policydesk/shared/errors";
import { fetchReminderPlan } from "@/lib/reminders/send-reminders";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchConnection } from "@/lib/whatsapp/connection";
import { ReminderPanel } from "./reminder-panel";

export async function ReminderCard() {
  return (
    <ReminderPanel
      {...(await loadPlan())}
    />
  );
}

// The rest of the dashboard must stay usable when this fails, so the reason is
// shown inside the card.
async function loadPlan() {
  try {
    const supabase = await createServerSupabaseClient();
    const [{ due, leftOut }, connection] = await Promise.all([fetchReminderPlan(supabase), fetchConnection(supabase)]);
    return {
      due: due.map(({ clientId, clientName, phone, text, mentions }) => ({ clientId, clientName, phone, text, mentions })),
      leftOut,
      isConnected: connection !== null
    };
  } catch (error) {
    return { due: [], leftOut: [], isConnected: false, loadError: errorMessage(error) };
  }
}
