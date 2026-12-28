import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { TEXTS } from "@policydesk/shared/texts";
import type { InstalmentPreview } from "./instalments";

type Instalments = InstalmentPreview["added"];

const MOST_NAMED = 3;

/** "Half-yearly" for "half_yearly". */
export const frequencyText = (frequency: string | null | undefined): string | null =>
  frequency ? (TEXTS.frequency[frequency as keyof typeof TEXTS.frequency] ?? frequency) : null;

const payments = (list: Instalments) => (list.length === 1 ? "1 payment" : `${list.length} payments`);

/** "₹1,000 due 5 Jan 2027 and 5 Feb 2027", and only the first and the last day of many. */
function daysOf(list: Instalments): string {
  const days = list.map(({ due_date }) => formatDate(due_date));
  const amounts = new Set(list.map(({ amount_due }) => amount_due));
  const amount = amounts.size === 1 ? `${formatRupees(list[0].amount_due)} due ` : "due ";
  if (days.length > MOST_NAMED) return `${amount}from ${days[0]} to ${days.at(-1)}`;
  return amount + [days.slice(0, -1).join(", "), days.at(-1)].filter(Boolean).join(" and ");
}

/** What saving a policy does to its payments. Nothing when it changes none. */
export function previewInWords({ added, removed, changed, counted, next_day }: InstalmentPreview, today: string): { lines: string[]; warning: string | null } {
  const lines = [
    added.length > 0 && `Adds ${payments(added)}: ${daysOf(added)}.`,
    changed.length > 0 && `Changes ${payments(changed)}: ${daysOf(changed)}.`,
    removed.length > 0 && `Removes ${payments(removed)} not paid yet: ${daysOf(removed)}.`,
    ...counted.map(({ due_date }) => `Your payment due ${formatDate(due_date)} counts as one of them.`),
    next_day && (added.length > 0
      ? `The next one is due ${formatDate(next_day)}.`
      : `The next payment is due ${formatDate(next_day)}, and is added 60 days before.`)
  ].filter((line): line is string => Boolean(line));

  const late = added.filter(({ due_date }) => due_date < today).length;
  if (late === 0) return { lines, warning: null };
  const isOne = late === 1;
  return {
    lines,
    warning: `${isOne ? "One of them is" : `${late} of them are`} already overdue. If ${isOne ? "it was" : "they were"} paid, choose a later first day.`
  };
}
