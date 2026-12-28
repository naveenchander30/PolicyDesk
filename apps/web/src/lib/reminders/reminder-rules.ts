import { amountOwed } from "@policydesk/shared/payment-status";
import { addDays, dayInIndia, formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { whatsAppNumber } from "@/lib/phone";

const DAYS_AHEAD = 7;
const DAYS_BETWEEN_REMINDERS = 3;
const MAX_PAYMENTS_IN_TEXT = 5;

/** A payment as the reminder query returns it. */
export type ReminderPayment = {
  id: string;
  status: string;
  due_date: string;
  amount_due: number | null;
  amount_paid: number | null;
  policies: {
    policy_number: string | null;
    status: string | null;
    insurance_types: { name: string };
    clients: { id: string; name: string; phone: string };
  };
  /** The latest reminder about this payment, or nothing. */
  reminder_logs: { id: string; status: string | null; created_at: string }[];
};

/** One message to one client. */
export type Reminder = {
  clientId: string;
  clientName: string;
  phone: string;
  text: string;
  payments: ReminderPayment[];
};

export type LeftOutClient = {
  clientId: string;
  clientName: string;
  reason: string;
};

export type ReminderPlan = {
  due: Reminder[];
  leftOut: LeftOutClient[];
};

/** Payments due on this day or earlier call for a reminder. */
export function lastDueDay(now: Date = new Date()): string {
  return addDays(dayInIndia(now), DAYS_AHEAD);
}

/** Works out who should get a reminder now, and what it says. Oldest debt first. */
export function planReminders(payments: ReminderPayment[], now: Date = new Date()): ReminderPlan {
  const lastDay = lastDueDay(now);
  const recently = now.getTime() - DAYS_BETWEEN_REMINDERS * 24 * 60 * 60 * 1000;

  const byClient = new Map<string, ReminderPayment[]>();
  for (const payment of payments.toSorted((a, b) => a.due_date.localeCompare(b.due_date))) {
    const { status, clients: client } = payment.policies;
    if (status !== "active" || payment.due_date > lastDay || amountOwed(payment) === 0) continue;
    byClient.set(client.id, [...(byClient.get(client.id) ?? []), payment]);
  }

  const plan: ReminderPlan = { due: [], leftOut: [] };
  for (const clientPayments of byClient.values()) {
    const client = clientPayments[0].policies.clients;
    const who = { clientId: client.id, clientName: oneLine(client.name) };
    const phone = whatsAppNumber(client.phone);
    const recentReminder = clientPayments
      .flatMap((payment) => payment.reminder_logs)
      .find((log) => log.status !== "failed" && Date.parse(log.created_at) > recently);

    if (recentReminder?.status === "sent") continue;

    if (recentReminder) {
      // It is being sent right now, WhatsApp never answered, or the server stopped
      // halfway. The message may have gone out, so the client is not messaged
      // again yet.
      plan.leftOut.push({
        ...who,
        reason: `A reminder was started on ${formatDate(recentReminder.created_at)}, but it is not certain that it was sent. The next one can go out ${DAYS_BETWEEN_REMINDERS} days later.`
      });
    } else if (!phone) {
      plan.leftOut.push({
        ...who,
        reason: `"${client.phone}" is not a number WhatsApp can use. Enter 10 digits, or + and the country code.`
      });
    } else {
      plan.due.push({ ...who, phone, text: reminderText(clientPayments), payments: clientPayments });
    }
  }

  return plan;
}

function reminderText(payments: ReminderPayment[]): string {
  const parts = payments.slice(0, MAX_PAYMENTS_IN_TEXT).map((payment) => {
    const { policy_number: number, insurance_types: type } = payment.policies;
    const policy = oneLine(`${type.name} policy ${number ?? ""}`);
    return `${policy}: ${formatRupees(amountOwed(payment))} due ${formatDate(payment.due_date)}`;
  });

  const more = payments.length - parts.length;
  if (more > 0) parts.push(`and ${more} more`);

  return parts.join("; ");
}

/** WhatsApp refuses a value with line breaks, tabs or several spaces in a row. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
