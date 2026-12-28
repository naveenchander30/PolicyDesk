import { formatDate } from "@policydesk/shared/dates";
import { formatRupees } from "@policydesk/shared/money";
import { dueInWords } from "@policydesk/shared/rosette";
import type { NextDue } from "./next-due";

/** "26 days late", "due 5 Jan 2027". */
export function dueText({ state, day }: NextDue, today: string): string {
  if (state === "none") return "nothing to pay";
  if (state === "late") return dueInWords(day, today);
  if (!day) return "no due date";
  return day === today ? "due today" : `due ${formatDate(day)}`;
}

type DueCellsProps = {
  due: NextDue;
  today: string;
  /** Shown instead of what is owed. */
  amount?: number | null;
  /** Said before it on phones, where its own column has no room. */
  what?: string;
};

/** When, and how much, for lists of clients and policies. */
export function DueCells({ due, today, amount, what }: DueCellsProps) {
  const isLate = due.state === "late" ? "is-late" : undefined;
  const shown = amount === undefined ? (due.state === "none" ? null : due.owed) : amount;
  return (
    <>
      <td className="row-note">
        <i className={isLate}>{what && <span className="is-narrow">{what}, </span>}{dueText(due, today)}</i>
      </td>
      <td className="row-amount amount">{shown === null ? "—" : formatRupees(shown)}</td>
    </>
  );
}
