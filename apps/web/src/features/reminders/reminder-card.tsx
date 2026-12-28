import { loadReminderPlan } from "./reminder-plan.server";
import { type Part, ReminderPanel } from "./reminder-panel";

const ROWS_PER_PAGE = 50;

/** Which page of each of the three lists is open. */
export type ReminderPages = { ready?: number; permission?: number; other?: number };

/** Who can be reminded now, what they would be told, and who has to be looked at first. */
export async function ReminderCard({ ready, permission, other }: ReminderPages = {}) {
  const { due, needPermission, others, ...rest } = await loadReminderPlan();
  return (
    <ReminderPanel
      {...rest}
      due={partOf(due, ready)}
      needPermission={partOf(needPermission, permission)}
      others={partOf(others, other)}
    />
  );
}

/** Only these rows go to the browser. With thousands of late payments the whole list would be megabytes. */
function partOf<Row>(rows: Row[], requested = 1): Part<Row> {
  const lastPage = Math.max(1, Math.ceil(rows.length / ROWS_PER_PAGE));
  const page = Math.min(Math.max(1, requested), lastPage);
  const start = (page - 1) * ROWS_PER_PAGE;
  return { rows: rows.slice(start, start + ROWS_PER_PAGE), total: rows.length, page, lastPage };
}
