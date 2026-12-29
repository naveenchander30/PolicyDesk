import { formatDate } from "@policydesk/shared/dates";
import type { Grace } from "@policydesk/shared/grace";
import { formatRupees } from "@policydesk/shared/money";
import { TEXTS } from "@policydesk/shared/texts";
import type { InstalmentPreview } from "./instalments";

/** "Half-yearly" for "half_yearly". */
export const frequencyInWords = (frequency: string | null | undefined): string =>
  TEXTS.frequency[frequency as keyof typeof TEXTS.frequency] ?? "—";

/** A few words for lists, next to how late the payment is. The full sentence is on the page of the policy. */
export function graceInShort(grace: Grace): string | null {
  if (grace.state === "over") return grace.days === 0 ? "usually no extra time" : "extra time is over";
  if (grace.state !== "running") return null;
  if (grace.daysLeft === 0) return "last day to pay late";
  return grace.daysLeft === 1 ? "1 day left to pay late" : `${grace.daysLeft} days left to pay late`;
}

type Instalments = InstalmentPreview["added"];

const MOST_NAMED = 3;

const count = (payments: Instalments) => (payments.length === 1 ? "1 payment" : `${payments.length} payments`);

/** "₹1,000 due 5 Jan 2027 and 5 Feb 2027", and only the first and the last day of many. */
function daysOf(payments: Instalments): string {
  const days = payments.map(({ due_date }) => formatDate(due_date));
  const isSameAmount = payments.every(({ amount_due }) => amount_due === payments[0].amount_due);
  const amount = isSameAmount ? `${formatRupees(payments[0].amount_due)} due ` : "due ";
  if (days.length > MOST_NAMED) return `${amount}from ${days[0]} to ${days.at(-1)}`;
  return amount + [days.slice(0, -1).join(", "), days.at(-1)].filter(Boolean).join(" and ");
}

/** What saving a policy does to its payments, one sentence each. */
export function previewInWords({ added, removed, changed, counted, near, next_day }: InstalmentPreview): string[] {
  const sentences = [
    added.length > 0 && `Adds ${count(added)}: ${daysOf(added)}.`,
    changed.length > 0 && `Changes ${count(changed)}: ${daysOf(changed)}.`,
    removed.length > 0 && `Removes ${count(removed)} not paid yet: ${daysOf(removed)}.`,
    ...counted.map(({ due_date }) => `Your payment due ${formatDate(due_date)} counts as one of them.`),
    ...near.map(
      ({ due_date, amount_due }) =>
        `You also have a payment of ${formatRupees(amount_due)} due ${formatDate(due_date)}. If it is this premium, delete one of the two.`,
    ),
    next_day &&
      (added.length > 0
        ? `The next one is due ${formatDate(next_day)}.`
        : `The next payment is due ${formatDate(next_day)}, and is added 60 days before.`),
  ].filter((sentence) => typeof sentence === "string");
  return sentences.length > 0 ? sentences : ["No payment changes."];
}

/** For an agent who enters an older policy: its first payments may have been paid long ago. */
export function lateInstalmentsWarning({ added }: InstalmentPreview, today: string): string | null {
  const late = added.filter(({ due_date }) => due_date < today).length;
  if (late === 0) return null;
  return late === 1
    ? "One of them is already overdue. If it was paid, choose a later first day."
    : `${late} of them are already overdue. If they were paid, choose a later first day.`;
}

/** "5 payments from the pause are not added: ₹1,000 due from 5 Jan 2027 to 5 May 2027." */
export const missedInWords = (missed: Instalments): string =>
  `${count(missed)} from the pause ${missed.length === 1 ? "is" : "are"} not added: ${daysOf(missed)}.`;
