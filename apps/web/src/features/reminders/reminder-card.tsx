import { errorMessage } from "@policydesk/shared/errors";
import { fetchReminderPlan } from "@/lib/reminders/send-reminders";
import { isWhatsAppConfigured, NOT_CONFIGURED } from "@/lib/reminders/whatsapp";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ReminderPanel } from "./reminder-panel";

export async function ReminderCard() {
  return (
    <ReminderPanel
      {...(await loadPlan())}
      notConfigured={isWhatsAppConfigured() ? undefined : NOT_CONFIGURED}
    />
  );
}

// The rest of the dashboard must stay usable when this fails, so the reason is
// shown inside the card.
async function loadPlan() {
  try {
    const { due, leftOut } = await fetchReminderPlan(await createServerSupabaseClient());
    return {
      due: due.map(({ clientId, clientName, phone, text }) => ({ clientId, clientName, phone, text })),
      leftOut
    };
  } catch (error) {
    return { due: [], leftOut: [], loadError: errorMessage(error) };
  }
}
