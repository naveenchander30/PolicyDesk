import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { errorMessage } from "@policydesk/shared/errors";
import { lastDueDay, planReminders, type Reminder, type ReminderPayment, type ReminderPlan } from "./reminder-rules";
import { sendWhatsAppMessage, TEMPLATE_NAME } from "./whatsapp";

const MAX_ROWS = 1000;
const SENT_AT_ONCE = 10;
const DUPLICATE_KEY = "23505";

type Failure = { clientName: string; reason: string };

export type ReminderRun = {
  sent: number;
  failed: Failure[];
  /** Clients on the agent's list who no longer needed a message. */
  skipped: number;
};

export async function fetchReminderPlan(supabase: SupabaseClient): Promise<ReminderPlan> {
  const payments: ReminderPayment[] = [];

  // One request returns at most 1,000 rows, so ask until all have arrived.
  for (;;) {
    const { data, error, count } = await supabase
      .from("payments")
      .select(
        "id, status, due_date, amount_due, amount_paid, " +
          "policies!inner(policy_number, status, insurance_types(name), clients(id, name, phone)), " +
          "reminder_logs(id, status, created_at)",
        { count: "exact" }
      )
      .neq("status", "paid")
      .lte("due_date", lastDueDay())
      .eq("policies.status", "active")
      .order("id")
      .range(payments.length, payments.length + MAX_ROWS - 1)
      .order("created_at", { referencedTable: "reminder_logs", ascending: false })
      .limit(1, { referencedTable: "reminder_logs" });

    if (error) throw error;
    payments.push(...(data as unknown as ReminderPayment[]));
    if (data.length === 0 || payments.length >= (count ?? 0)) return planReminders(payments);
  }
}

/** Messages those of the given clients who are due a reminder at this moment. */
export async function sendReminders(supabase: SupabaseClient, clientIds: string[]): Promise<ReminderRun> {
  const chosen = new Set(clientIds);
  const { due } = await fetchReminderPlan(supabase);
  const reminders = due.filter((reminder) => chosen.has(reminder.clientId));

  const outcomes: ("sent" | "skipped" | Failure)[] = [];
  for (let i = 0; i < reminders.length; i += SENT_AT_ONCE) {
    const batch = reminders.slice(i, i + SENT_AT_ONCE);
    outcomes.push(...(await Promise.all(batch.map((reminder) => remind(supabase, reminder)))));
  }

  const sent = outcomes.filter((outcome) => outcome === "sent").length;
  const failed = outcomes.filter((outcome) => typeof outcome === "object");
  return { sent, failed, skipped: chosen.size - sent - failed.length };
}

async function remind(supabase: SupabaseClient, reminder: Reminder): Promise<"sent" | "skipped" | Failure> {
  const { clientName, phone, text, payments } = reminder;
  const logs = payments.map((payment) => ({
    id: nextLogId(payment),
    payment_id: payment.id,
    destination_phone: phone,
    template_name: TEMPLATE_NAME,
    status: "pending"
  }));

  const { error } = await supabase.from("reminder_logs").insert(logs);
  if (error?.code === DUPLICATE_KEY) return "skipped";
  if (error) return { clientName, reason: `Not sent, because it could not be recorded. ${errorMessage(error)}` };

  const result = await sendWhatsAppMessage(phone, clientName, text);

  // The rows stay "pending" when the message may have arrived, and also when this
  // update fails. The client is then left out for the next days instead of being
  // messaged twice.
  await supabase
    .from("reminder_logs")
    .update(
      result.sent
        ? { status: "sent", provider_message_id: result.messageId, sent_at: new Date().toISOString() }
        : { status: result.mayHaveArrived ? "pending" : "failed", provider_response: result.response }
    )
    .in("id", logs.map((log) => log.id));

  return result.sent ? "sent" : { clientName, reason: result.reason };
}

/**
 * Two runs can overlap: a double click, or the dashboard open in two tabs. Both
 * then work out the same ids here, and the database accepts an id only once, so
 * only one of them gets to send.
 */
function nextLogId(payment: ReminderPayment): string {
  const previousId = payment.reminder_logs[0]?.id ?? "";
  return createHash("sha256").update(payment.id + previousId).digest("hex").slice(0, 32);
}
