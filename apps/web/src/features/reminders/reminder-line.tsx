import Link from "next/link";
import { loadReminderPlan } from "./reminder-plan.server";

const clients = (number: number) => `${number.toLocaleString("en-IN")} ${number === 1 ? "client" : "clients"}`;

/** One line on Today: how many clients can be reminded, and what stands in the way of the others. */
export async function ReminderLine() {
  const { due, needPermission, others, problem, loadError } = await loadReminderPlan();

  if (loadError) {
    return (
      <div className="reminder-line">
        <p className="is-late" role="alert">Could not work out who needs a reminder. {loadError}</p>
        <a href="/today" className="button button-secondary">Try again</a>
      </div>
    );
  }

  const isNobody = due.length + needPermission.length + others.length === 0;
  return (
    <div className="reminder-line">
      <div>
        {isNobody && <p>Nobody needs a reminder right now.</p>}
        {!isNobody && (
          <p>
            <b>{due.length === 0 ? "No client" : clients(due.length)} can be reminded.</b>
            {needPermission.length > 0 && <> {clients(needPermission.length)} must agree to messages first.</>}
            {others.length > 0 && <> {clients(others.length)} cannot be messaged.</>}
          </p>
        )}
        {problem && <p className="is-late" role="alert">{problem} <Link href="/settings">Open Settings</Link></p>}
      </div>
      {!isNobody && <Link href="/reminders" className="button button-secondary">Review reminders</Link>}
    </div>
  );
}

/** As high as the line itself, so that the list below does not jump. */
export function ReminderLineLoading() {
  return (
    <div className="reminder-line">
      <p>Checking who can be reminded...</p>
    </div>
  );
}
